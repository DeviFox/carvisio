package auth

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/DeviFox/carfolio/server/internal/httpx"
	"github.com/coreos/go-oidc/v3/oidc"
	"golang.org/x/oauth2"
)

const (
	googleFlowTTL    = 10 * time.Minute
	googleFlowCookie = "carvisio_google"
	googleLinkCookie = "carvisio_google_link"
)

type googleLinkTicket struct {
	UserID  string `json:"user_id"`
	Email   string `json:"email"`
	Subject string `json:"subject"`
}

type googleLogin struct {
	oauth    oauth2.Config
	verifier *oidc.IDTokenVerifier
	client   *http.Client
}

func newGoogleLogin(opts Options) *googleLogin {
	if opts.GoogleClientID == "" || opts.GoogleClientSecret == "" {
		return nil
	}
	client := &http.Client{Timeout: 8 * time.Second}
	ctx := oidc.ClientContext(context.Background(), client)
	keys := oidc.NewRemoteKeySet(ctx, "https://www.googleapis.com/oauth2/v3/certs")
	return &googleLogin{
		oauth: oauth2.Config{
			ClientID:     opts.GoogleClientID,
			ClientSecret: opts.GoogleClientSecret,
			RedirectURL:  opts.GoogleRedirectURI,
			Scopes:       []string{oidc.ScopeOpenID, "email"},
			Endpoint: oauth2.Endpoint{
				AuthURL:   "https://accounts.google.com/o/oauth2/v2/auth",
				TokenURL:  "https://oauth2.googleapis.com/token",
				AuthStyle: oauth2.AuthStyleInParams,
			},
		},
		verifier: oidc.NewVerifier("https://accounts.google.com", keys, &oidc.Config{ClientID: opts.GoogleClientID}),
		client:   client,
	}
}

func (h *Handler) googleStatus(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	httpx.WriteJSON(w, http.StatusOK, map[string]bool{"enabled": h.google != nil})
}

func (h *Handler) googleStart(w http.ResponseWriter, r *http.Request) {
	googleRedirectHeaders(w)
	if !h.ipLimiter.Allow(h.clientIP(r)) {
		h.googleReturn(w, r, "error")
		return
	}
	verifier, _, err := newToken()
	if err != nil {
		h.log.Error("generate Google login verifier", "err", err)
		h.googleReturn(w, r, "error")
		return
	}
	h.clearGoogleLinkCookie(w, r)
	h.setGoogleCookie(w, googleFlowCookie, h.google.seal(googleFlowCookie, verifier, time.Now().Add(googleFlowTTL)), int(googleFlowTTL.Seconds()))
	destination := h.google.oauth.AuthCodeURL(googleProof("state", verifier),
		oauth2.S256ChallengeOption(verifier), oidc.Nonce(googleProof("nonce", verifier)))
	http.Redirect(w, r, destination, http.StatusSeeOther)
}

func (h *Handler) googleCallback(w http.ResponseWriter, r *http.Request) {
	googleRedirectHeaders(w)
	query := r.URL.Query()
	cookie, err := r.Cookie(h.googleCookieName(googleFlowCookie))
	if err != nil {
		h.googleReturn(w, r, "error")
		return
	}
	verifier, ok := h.google.unseal(googleFlowCookie, cookie.Value, time.Now())
	if !ok || len(verifier) != 43 || !hmac.Equal([]byte(query.Get("state")), []byte(googleProof("state", verifier))) {
		h.googleReturn(w, r, "error")
		return
	}
	h.setGoogleCookie(w, googleFlowCookie, "", -1)
	if query.Get("error") != "" || query.Get("code") == "" || !h.ipLimiter.Allow(h.clientIP(r)) {
		h.googleReturn(w, r, "error")
		return
	}

	subject, email, err := h.google.identity(r.Context(), query.Get("code"), verifier)
	if err != nil {
		// Provider errors can contain credentials. identity only returns fixed messages.
		h.log.Warn("Google login rejected", "reason", err.Error())
		h.googleReturn(w, r, "error")
		return
	}
	user, err := h.store.UserByGoogle(r.Context(), subject, email)
	if errors.Is(err, ErrEmailTaken) {
		h.beginGoogleLink(w, r, email, subject)
		return
	}
	if err != nil {
		h.log.Error("load Google account", "err", err)
		h.googleReturn(w, r, "error")
		return
	}
	if err := h.startSession(w, r, user.ID); err != nil {
		h.log.Error("start Google session", "err", err)
		h.googleReturn(w, r, "error")
		return
	}
	h.googleReturn(w, r, "")
}

func (h *Handler) beginGoogleLink(w http.ResponseWriter, r *http.Request, email, subject string) {
	user, hash, err := h.store.UserByEmail(r.Context(), email)
	if err != nil || hash == "" {
		if err != nil && !errors.Is(err, ErrNotFound) {
			h.log.Error("find Google link account", "err", err)
		}
		h.googleReturn(w, r, "error")
		return
	}
	payload, err := json.Marshal(googleLinkTicket{UserID: user.ID, Email: user.Email, Subject: subject})
	if err != nil {
		h.serverError(w, "encode Google link ticket", err)
		return
	}
	value := h.google.seal(googleLinkCookie, base64.RawURLEncoding.EncodeToString(payload), time.Now().Add(googleFlowTTL))
	h.setGoogleCookie(w, googleLinkCookie, value, int(googleFlowTTL.Seconds()))
	h.googleReturn(w, r, "email_taken")
}

func (h *Handler) googleLink(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	ticket, ok := h.readGoogleLinkTicket(r)
	if !ok {
		h.clearGoogleLinkCookie(w, r)
		httpx.Error(w, http.StatusGone, "Google link expired")
		return
	}
	var in credentials
	if err := httpx.ReadJSON(w, r, &in); err != nil {
		httpx.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	if normalizeEmail(in.Email) != ticket.Email {
		httpx.Error(w, http.StatusUnauthorized, "invalid email or password")
		return
	}
	user, hash, ok := h.verifyPasswordLogin(w, r, ticket.Email, in.Password)
	if !ok {
		return
	}
	if user.ID != ticket.UserID {
		h.clearGoogleLinkCookie(w, r)
		httpx.Error(w, http.StatusGone, "Google link expired")
		return
	}
	if err := h.store.LinkGoogle(r.Context(), user, hash, ticket.Subject); err != nil {
		if errors.Is(err, ErrGoogleLinkConflict) {
			h.clearGoogleLinkCookie(w, r)
			httpx.Error(w, http.StatusConflict, "Google account could not be linked")
			return
		}
		h.serverError(w, "link Google account", err)
		return
	}
	if err := h.startSession(w, r, user.ID); err != nil {
		h.serverError(w, "start Google link session", err)
		return
	}
	h.emailLimiter.Reset(ticket.Email)
	h.clearGoogleLinkCookie(w, r)
	httpx.WriteJSON(w, http.StatusOK, user)
}

func (h *Handler) readGoogleLinkTicket(r *http.Request) (googleLinkTicket, bool) {
	var ticket googleLinkTicket
	cookie, err := r.Cookie(h.googleCookieName(googleLinkCookie))
	if err != nil {
		return ticket, false
	}
	value, ok := h.google.unseal(googleLinkCookie, cookie.Value, time.Now())
	if !ok {
		return ticket, false
	}
	payload, err := base64.RawURLEncoding.DecodeString(value)
	if err != nil || json.Unmarshal(payload, &ticket) != nil {
		return ticket, false
	}
	return ticket, ticket.UserID != "" && ticket.Email != "" && ticket.Subject != ""
}

func (g *googleLogin) identity(ctx context.Context, code, verifier string) (string, string, error) {
	ctx, cancel := context.WithTimeout(oidc.ClientContext(ctx, g.client), 12*time.Second)
	defer cancel()
	token, err := g.oauth.Exchange(ctx, code, oauth2.VerifierOption(verifier))
	if err != nil {
		return "", "", errors.New("token exchange failed")
	}
	raw, ok := token.Extra("id_token").(string)
	if !ok || raw == "" {
		return "", "", errors.New("ID token missing")
	}
	id, err := g.verifier.Verify(ctx, raw)
	if err != nil || id.Subject == "" || len(id.Subject) > 255 || !hmac.Equal([]byte(id.Nonce), []byte(googleProof("nonce", verifier))) {
		return "", "", errors.New("invalid ID token")
	}
	var claims struct {
		Email           string `json:"email"`
		EmailVerified   bool   `json:"email_verified"`
		AuthorizedParty string `json:"azp"`
	}
	if err := id.Claims(&claims); err != nil || (claims.AuthorizedParty != "" && claims.AuthorizedParty != g.oauth.ClientID) ||
		(len(id.Audience) > 1 && claims.AuthorizedParty != g.oauth.ClientID) {
		return "", "", errors.New("invalid ID token claims")
	}
	email := normalizeEmail(claims.Email)
	if !claims.EmailVerified || validateEmail(email) != "" {
		return "", "", errors.New("verified email missing")
	}
	return id.Subject, email, nil
}

func googleRedirectHeaders(w http.ResponseWriter) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
}

func (h *Handler) googleReturn(w http.ResponseWriter, r *http.Request, outcome string) {
	destination := h.opts.AppURL + "/login/"
	if outcome != "" {
		destination += "?google=" + outcome + "&showGoogle=1"
	}
	http.Redirect(w, r, destination, http.StatusSeeOther)
}

func (h *Handler) googleCookieName(name string) string {
	if h.opts.SecureCookie {
		return "__Host-" + name
	}
	return name
}

func (h *Handler) clearGoogleLinkCookie(w http.ResponseWriter, r *http.Request) {
	if _, err := r.Cookie(h.googleCookieName(googleLinkCookie)); err == nil {
		h.setGoogleCookie(w, googleLinkCookie, "", -1)
	}
}

func (h *Handler) setGoogleCookie(w http.ResponseWriter, name, value string, maxAge int) {
	http.SetCookie(w, &http.Cookie{
		Name:     h.googleCookieName(name),
		Value:    value,
		Path:     "/",
		MaxAge:   maxAge,
		HttpOnly: true,
		Secure:   h.opts.SecureCookie,
		SameSite: http.SameSiteLaxMode,
	})
}

// State and nonce are public, while the verifier stays in the HttpOnly cookie.
func googleProof(purpose, verifier string) string {
	sum := sha256.Sum256([]byte(purpose + ":" + verifier))
	return base64.RawURLEncoding.EncodeToString(sum[:])
}

func (g *googleLogin) seal(purpose, value string, expires time.Time) string {
	payload := value + "." + strconv.FormatInt(expires.Unix(), 10)
	return payload + "." + g.sign(purpose, payload)
}

func (g *googleLogin) sign(purpose, payload string) string {
	mac := hmac.New(sha256.New, []byte(g.oauth.ClientSecret))
	mac.Write([]byte("carvisio-google-login:" + purpose + ":" + payload))
	return base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}

func (g *googleLogin) unseal(purpose, cookieValue string, now time.Time) (string, bool) {
	value, rest, ok := strings.Cut(cookieValue, ".")
	if !ok {
		return "", false
	}
	deadline, signature, ok := strings.Cut(rest, ".")
	if !ok || !hmac.Equal([]byte(signature), []byte(g.sign(purpose, value+"."+deadline))) {
		return "", false
	}
	expires, err := strconv.ParseInt(deadline, 10, 64)
	if err != nil || now.Unix() >= expires {
		return "", false
	}
	return value, true
}
