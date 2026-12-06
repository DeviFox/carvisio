package notifications

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/netip"
	"strings"
	"testing"
	"time"

	webpush "github.com/SherClockHolmes/webpush-go"
)

func TestValidEndpoint(t *testing.T) {
	tests := map[string]bool{
		"https://fcm.googleapis.com/fcm/send/reference":                true,
		"https://updates.push.services.mozilla.com/wpush/v2/reference": true,
		"https://web.push.apple.com/reference":                         true,
		"https://alternate.push.apple.com/reference":                   true,
		"https://wns2.notify.windows.com/reference?token=sample":       true,
		"http://fcm.googleapis.com/fcm/send/reference":                 false,
		"https://fcm.googleapis.com":                                   false,
		"https://fcm.googleapis.com:443/fcm/send/reference":            false,
		"https://fcm.googleapis.com.evil.example/fcm/send/reference":   false,
		"https://notpush.apple.com/reference":                          false,
		"https://fcm.googleapis.com@destination.example/reference":     false,
		"https://fcm.googleapis.com/fcm/send/reference#fragment":       false,
		"https://localhost/reference":                                  false,
	}
	for endpoint, want := range tests {
		if got := validEndpoint(endpoint); got != want {
			t.Errorf("validEndpoint(%q) = %t, want %t", endpoint, got, want)
		}
	}
}

func TestPublicIP(t *testing.T) {
	for _, address := range []string{"127.0.0.1", "10.1.1.1", "100.64.1.1", "198.18.1.1", "169.254.169.254", "::1", "fd00::1", "::ffff:192.168.1.1"} {
		if publicIP(netip.MustParseAddr(address)) {
			t.Errorf("accepted private address %s", address)
		}
	}
}

func TestNewSenderKeyPair(t *testing.T) {
	privateKey, publicKey, err := webpush.GenerateVAPIDKeys()
	if err != nil {
		t.Fatal(err)
	}
	if _, err := NewSender(publicKey, privateKey, "https://carvisio.example"); err != nil {
		t.Fatal(err)
	}
	if _, err := NewSender(publicKey, privateKey, "mailto:admin@carvisio.example"); err != nil {
		t.Fatal(err)
	}
	if _, err := NewSender(publicKey, privateKey, "http://localhost:3017"); err == nil {
		t.Error("accepted an insecure contact URL")
	}
	otherKey, _, err := webpush.GenerateVAPIDKeys()
	if err != nil {
		t.Fatal(err)
	}
	if _, err := NewSender(publicKey, otherKey, "https://carvisio.example"); err == nil {
		t.Error("accepted a mismatched key pair")
	}
}

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(req *http.Request) (*http.Response, error) {
	return f(req)
}

func TestSendProviderResponses(t *testing.T) {
	privateKey, publicKey, err := webpush.GenerateVAPIDKeys()
	if err != nil {
		t.Fatal(err)
	}
	sender, err := NewSender(publicKey, privateKey, "https://carvisio.example")
	if err != nil {
		t.Fatal(err)
	}
	_, subscriptionKey, err := webpush.GenerateVAPIDKeys()
	if err != nil {
		t.Fatal(err)
	}
	sub := Subscription{
		InstallationID: "1728cf69-b27e-4eab-bc1a-1119541928b9",
		Endpoint:       "https://fcm.googleapis.com/fcm/send/reference",
		P256DH:         subscriptionKey,
		Auth:           "AAAAAAAAAAAAAAAAAAAAAA",
	}
	payload := Payload{Title: "Carvisio", Body: "Reminder", URL: "/", Tag: "test-delivery"}
	providerStatus := http.StatusCreated
	calls := 0
	sender.client.Transport = roundTripFunc(func(req *http.Request) (*http.Response, error) {
		calls++
		if req.Method != http.MethodPost || req.URL.String() != sub.Endpoint {
			t.Errorf("unexpected outgoing method or URL")
		}
		if !strings.HasPrefix(req.Header.Get("Authorization"), "vapid t=") ||
			req.Header.Get("Content-Encoding") != "aes128gcm" ||
			req.Header.Get("TTL") != "300" || len(req.Header.Get("Topic")) != 24 {
			t.Error("missing the expected VAPID, encoding, TTL or topic header")
		}
		body, err := io.ReadAll(req.Body)
		if err != nil || len(body) == 0 || strings.Contains(string(body), sub.InstallationID) {
			t.Error("expected an encrypted payload")
		}
		return &http.Response{
			StatusCode: providerStatus,
			Header:     http.Header{"Retry-After": {"120"}, "Location": {"https://destination.example/"}},
			Body:       io.NopCloser(strings.NewReader("provider response")),
		}, nil
	})
	send := func() error { return sender.Send(context.Background(), sub, payload, 5*time.Minute) }
	if err := send(); err != nil {
		t.Fatal(err)
	}
	providerStatus = http.StatusGone
	if err := send(); !errors.Is(err, ErrSubscriptionGone) {
		t.Errorf("gone response mapped to %v", err)
	}
	providerStatus = http.StatusTemporaryRedirect
	if err := send(); !errors.Is(err, ErrPushRejected) || calls != 3 {
		t.Errorf("redirect produced %v after %d requests", err, calls)
	}
	providerStatus = http.StatusTooManyRequests
	var retry *PushRetryError
	if err := send(); !errors.As(err, &retry) || retry.RetryAfter != 2*time.Minute {
		t.Errorf("rate limit response mapped to %v", err)
	}

	sender.client.Transport = roundTripFunc(func(req *http.Request) (*http.Response, error) {
		return nil, errors.New(req.URL.String())
	})
	if err := send(); err == nil || strings.Contains(err.Error(), sub.Endpoint) {
		t.Errorf("delivery failure was not sanitized")
	}
}
