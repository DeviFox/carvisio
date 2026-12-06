package notifications

import (
	"bytes"
	"context"
	"crypto/ecdh"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/mail"
	"net/netip"
	"net/url"
	"strconv"
	"strings"
	"time"

	webpush "github.com/SherClockHolmes/webpush-go"
)

type Payload struct {
	Title          string `json:"title"`
	Body           string `json:"body"`
	URL            string `json:"url"`
	Tag            string `json:"tag"`
	InstallationID string `json:"installationId"`
}

var (
	ErrSubscriptionGone = errors.New("push subscription has expired")
	ErrPushRejected     = errors.New("push delivery was rejected")
)

type PushRetryError struct {
	StatusCode int
	RetryAfter time.Duration
}

func (e *PushRetryError) Error() string {
	if e.StatusCode == 0 {
		return "could not contact the push service"
	}
	return fmt.Sprintf("push service returned HTTP %d", e.StatusCode)
}

type Sender struct {
	publicKey  string
	privateKey string
	subscriber string
	client     *http.Client
}

func NewSender(publicKey, privateKey, subject string) (*Sender, error) {
	if publicKey == "" && privateKey == "" {
		return nil, nil
	}
	pub, err := decodeKey(publicKey)
	if err != nil {
		return nil, errors.New("WEB_PUSH_PUBLIC_KEY must be a base64url P-256 public key")
	}
	rawPrivateKey, err := decodeKey(privateKey)
	if err != nil {
		return nil, errors.New("WEB_PUSH_PRIVATE_KEY must be a base64url P-256 private key")
	}
	private, err := ecdh.P256().NewPrivateKey(rawPrivateKey)
	if err != nil {
		return nil, errors.New("WEB_PUSH_PRIVATE_KEY must be a base64url P-256 private key")
	}
	if !bytes.Equal(pub, private.PublicKey().Bytes()) {
		return nil, errors.New("WEB_PUSH_PUBLIC_KEY does not match WEB_PUSH_PRIVATE_KEY")
	}
	subscriber, err := vapidSubscriber(subject)
	if err != nil {
		return nil, err
	}
	return &Sender{
		publicKey:  base64.RawURLEncoding.EncodeToString(pub),
		privateKey: base64.RawURLEncoding.EncodeToString(rawPrivateKey),
		subscriber: subscriber,
		client: &http.Client{
			// A subscription endpoint is supplied by the browser. Restrict its
			// host, resolve it again for every new connection and never follow
			// redirects or pick up an HTTP proxy from the process environment.
			Transport: &http.Transport{
				DialContext:         dialPushService,
				ForceAttemptHTTP2:   true,
				MaxIdleConns:        16,
				MaxIdleConnsPerHost: 4,
				IdleConnTimeout:     60 * time.Second,
				TLSHandshakeTimeout: 5 * time.Second,
			},
			Timeout:       10 * time.Second,
			CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		},
	}, nil
}

func vapidSubscriber(subject string) (string, error) {
	if strings.HasPrefix(subject, "mailto:") {
		// webpush-go adds mailto: to non-HTTPS subscribers.
		address := strings.TrimPrefix(subject, "mailto:")
		if parsed, err := mail.ParseAddress(address); err == nil && parsed.Address == address {
			return address, nil
		}
	}
	if parsed, err := url.Parse(subject); err == nil && parsed.Scheme == "https" && parsed.Hostname() != "" &&
		parsed.User == nil && parsed.Fragment == "" && strings.HasPrefix(subject, "https:") {
		return subject, nil
	}
	return "", errors.New("WEB_PUSH_SUBJECT must be an HTTPS URL or mailto: address")
}

func (s *Sender) Send(ctx context.Context, sub Subscription, payload Payload, ttl time.Duration) error {
	if !validEndpoint(sub.Endpoint) {
		return ErrPushRejected
	}
	payload.InstallationID = sub.InstallationID
	body, err := json.Marshal(payload)
	if err != nil {
		return ErrPushRejected
	}
	subscription := webpush.Subscription{
		Endpoint: sub.Endpoint,
		Keys:     webpush.Keys{P256dh: sub.P256DH, Auth: sub.Auth},
	}
	options := webpush.Options{
		HTTPClient:      s.client,
		Subscriber:      s.subscriber,
		TTL:             int(ttl / time.Second),
		Urgency:         webpush.UrgencyNormal,
		VAPIDPublicKey:  s.publicKey,
		VAPIDPrivateKey: s.privateKey,
	}
	if payload.Tag != "" {
		// RFC 8030 limits Topics to 32 base64url characters. A stable topic
		// lets the provider collapse retries still queued for the device.
		sum := sha256.Sum256([]byte(payload.Tag))
		options.Topic = base64.RawURLEncoding.EncodeToString(sum[:18])
	}
	response, err := webpush.SendNotificationWithContext(ctx, body, &subscription, &options)
	if err != nil {
		if errors.Is(err, webpush.ErrMaxPadExceeded) {
			return ErrPushRejected
		}
		// HTTP client's errors contain the endpoint, which is a capability URL.
		return &PushRetryError{}
	}
	defer response.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(response.Body, 4096))
	switch code := response.StatusCode; {
	case code >= 200 && code < 300:
		return nil
	case code == http.StatusNotFound, code == http.StatusGone:
		return ErrSubscriptionGone
	case code == http.StatusRequestTimeout, code == http.StatusTooManyRequests, code >= 500:
		return &PushRetryError{StatusCode: code, RetryAfter: parseRetryAfter(response.Header.Get("Retry-After"), time.Now())}
	default:
		return fmt.Errorf("%w (HTTP %d)", ErrPushRejected, code)
	}
}

func parseRetryAfter(value string, now time.Time) time.Duration {
	if seconds, err := strconv.ParseUint(value, 10, 32); err == nil {
		return time.Duration(seconds) * time.Second
	}
	if retryAt, err := http.ParseTime(value); err == nil && retryAt.After(now) {
		return retryAt.Sub(now)
	}
	return 0
}

func decodeKey(s string) ([]byte, error) {
	if strings.Contains(s, "\r") || strings.Contains(s, "\n") {
		return nil, errors.New("invalid key")
	}
	if strings.HasSuffix(s, "=") {
		return base64.URLEncoding.Strict().DecodeString(s)
	}
	return base64.RawURLEncoding.Strict().DecodeString(s)
}

func validEndpoint(endpoint string) bool {
	if len(endpoint) > 2048 || strings.ContainsAny(endpoint, "#\\") {
		return false
	}
	u, err := url.Parse(endpoint)
	if err != nil || u.Scheme != "https" || u.User != nil || u.Path == "" || u.Path == "/" || u.Port() != "" {
		return false
	}
	host := u.Hostname()
	return host == u.Host && allowedPushHost(host)
}

func allowedPushHost(host string) bool {
	switch host {
	case "fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com":
		return true
	default:
		return strings.HasSuffix(host, ".push.apple.com") || strings.HasSuffix(host, ".notify.windows.com")
	}
}

func dialPushService(ctx context.Context, network, address string) (net.Conn, error) {
	host, port, err := net.SplitHostPort(address)
	if err != nil || port != "443" || !allowedPushHost(host) {
		return nil, errors.New("push service host not allowed")
	}
	addresses, err := net.DefaultResolver.LookupNetIP(ctx, "ip", host)
	if err != nil {
		return nil, err
	}
	dialer := net.Dialer{Timeout: 4 * time.Second}
	for _, ip := range addresses {
		if !publicIP(ip) {
			continue
		}
		conn, err := dialer.DialContext(ctx, network, net.JoinHostPort(ip.String(), port))
		if err == nil {
			return conn, nil
		}
	}
	return nil, errors.New("could not connect to a public push service address")
}

var (
	carrierNAT = netip.MustParsePrefix("100.64.0.0/10")
	benchmark  = netip.MustParsePrefix("198.18.0.0/15")
)

func publicIP(addr netip.Addr) bool {
	ip := addr.Unmap()
	return ip.IsGlobalUnicast() && !ip.IsPrivate() && !carrierNAT.Contains(ip) && !benchmark.Contains(ip)
}
