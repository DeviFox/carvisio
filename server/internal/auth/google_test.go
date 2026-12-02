package auth

import (
	"context"
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"
	"golang.org/x/oauth2"
)

func TestGoogleRedirectChecksBrowserState(t *testing.T) {
	opts := Options{
		AppURL:             "https://carvisio.pro",
		SecureCookie:       true,
		GoogleClientID:     "test-client",
		GoogleClientSecret: "test-secret",
		GoogleRedirectURI:  "https://api.carvisio.pro/api/auth/google/callback",
	}
	h, err := NewHandler(nil, nil, nil, opts)
	if err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	h.Routes(mux)

	start := httptest.NewRecorder()
	mux.ServeHTTP(start, httptest.NewRequest(http.MethodGet, "/api/auth/google/start", nil))
	if start.Code != http.StatusSeeOther {
		t.Fatalf("start response = %d, want 303", start.Code)
	}
	location, err := url.Parse(start.Header().Get("Location"))
	if err != nil {
		t.Fatal(err)
	}
	cookies := start.Result().Cookies()
	if len(cookies) != 1 || cookies[0].Name != "__Host-carvisio_google" || !cookies[0].Secure ||
		!cookies[0].HttpOnly || cookies[0].Path != "/" || cookies[0].SameSite != http.SameSiteLaxMode {
		t.Fatalf("unexpected OAuth cookie: %v", cookies)
	}
	cookie := cookies[0]
	verifier, ok := h.google.unseal(googleFlowCookie, cookie.Value, time.Now())
	if !ok {
		t.Fatal("could not read OAuth cookie from start response")
	}
	query := location.Query()
	if location.Host != "accounts.google.com" || query.Get("redirect_uri") != opts.GoogleRedirectURI ||
		query.Get("code_challenge_method") != "S256" || query.Get("code_challenge") != oauth2.S256ChallengeFromVerifier(verifier) ||
		query.Get("state") != googleProof("state", verifier) || query.Get("nonce") != googleProof("nonce", verifier) ||
		query.Get("client_secret") != "" {
		t.Fatalf("unexpected authorization URL: %s", location)
	}

	for _, tc := range []struct {
		name        string
		state       string
		cookieValue string
		clears      bool
	}{
		{"missing cookie", query.Get("state"), "", false},
		{"wrong state", "wrong", cookie.Value, false},
		{"incorrect signature", query.Get("state"), cookie.Value + "invalid", false},
		{"expired cookie", query.Get("state"), h.google.seal(googleFlowCookie, verifier, time.Now().Add(-time.Minute)), false},
		{"Google declined access", query.Get("state"), cookie.Value, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			callback := httptest.NewRequest(http.MethodGet, "/api/auth/google/callback?error=access_denied&state="+tc.state, nil)
			if tc.cookieValue != "" {
				callback.AddCookie(&http.Cookie{Name: cookie.Name, Value: tc.cookieValue})
			}
			res := httptest.NewRecorder()
			mux.ServeHTTP(res, callback)
			if res.Code != http.StatusSeeOther || res.Header().Get("Location") != opts.AppURL+"/login/?google=error&showGoogle=1" {
				t.Fatalf("callback response = %d %q", res.Code, res.Header().Get("Location"))
			}
			cookies := res.Result().Cookies()
			if tc.clears {
				if len(cookies) != 1 || cookies[0].Name != cookie.Name || cookies[0].MaxAge != -1 {
					t.Fatalf("expected OAuth cookie deletion, got %v", cookies)
				}
			} else if len(cookies) != 0 {
				t.Fatalf("unexpected cookies: %v", cookies)
			}
		})
	}
}

func TestGoogleStatusFollowsConfiguration(t *testing.T) {
	tests := []struct {
		name    string
		options Options
		enabled bool
	}{
		{name: "disabled"},
		{
			name: "configured",
			options: Options{
				GoogleClientID: "test-client", GoogleClientSecret: "test-secret",
				GoogleRedirectURI: "https://api.carvisio.pro/api/auth/google/callback",
			},
			enabled: true,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			h, err := NewHandler(nil, nil, nil, tt.options)
			if err != nil {
				t.Fatal(err)
			}
			mux := http.NewServeMux()
			h.Routes(mux)

			res := httptest.NewRecorder()
			mux.ServeHTTP(res, httptest.NewRequest(http.MethodGet, "/api/auth/google/status", nil))
			var body struct {
				Enabled *bool `json:"enabled"`
			}
			if err := json.Unmarshal(res.Body.Bytes(), &body); err != nil {
				t.Fatal(err)
			}
			if res.Code != http.StatusOK || body.Enabled == nil || *body.Enabled != tt.enabled {
				t.Fatalf("status response = %d %s, want 200 with enabled = %t", res.Code, res.Body, tt.enabled)
			}
		})
	}
}

func TestGoogleRoutesRequireConfiguration(t *testing.T) {
	h, err := NewHandler(nil, nil, nil, Options{})
	if err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	h.Routes(mux)

	for _, route := range []struct {
		method string
		path   string
	}{
		{http.MethodGet, "/api/auth/google/start"},
		{http.MethodGet, "/api/auth/google/callback"},
		{http.MethodPost, "/api/auth/google/link"},
	} {
		res := httptest.NewRecorder()
		mux.ServeHTTP(res, httptest.NewRequest(route.method, route.path, nil))
		if res.Code != http.StatusNotFound {
			t.Errorf("%s %s returned %d, want 404", route.method, route.path, res.Code)
		}
	}
}

func TestGoogleIdentityValidatesIDToken(t *testing.T) {
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	const clientID, verifier = "test-client", "test-verifier"
	g := newGoogleLogin(Options{GoogleClientID: clientID, GoogleClientSecret: "test-secret"})
	g.verifier = oidc.NewVerifier("https://accounts.google.com", &oidc.StaticKeySet{PublicKeys: []crypto.PublicKey{&key.PublicKey}}, &oidc.Config{ClientID: clientID})

	for _, tc := range []struct {
		name     string
		audience string
		nonce    string
		verified bool
		want     bool
	}{
		{"valid", clientID, googleProof("nonce", verifier), true, true},
		{"wrong audience", "another-client", googleProof("nonce", verifier), true, false},
		{"wrong nonce", clientID, "wrong-nonce", true, false},
		{"unverified email", clientID, googleProof("nonce", verifier), false, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			idToken := signedGoogleTestToken(t, key, map[string]any{
				"iss": "https://accounts.google.com", "aud": tc.audience, "sub": "google-user",
				"nonce": tc.nonce, "email": "Owner@example.com", "email_verified": tc.verified,
				"iat": time.Now().Unix(), "exp": time.Now().Add(time.Minute).Unix(),
			})
			g.client = &http.Client{Transport: googleTestTransport(func(r *http.Request) (*http.Response, error) {
				if err := r.ParseForm(); err != nil {
					t.Fatal(err)
				}
				if r.Form.Get("code_verifier") != verifier || r.Form.Get("code") != "test-code" {
					t.Fatal("token exchange did not send the code and PKCE verifier")
				}
				return &http.Response{StatusCode: http.StatusOK, Header: http.Header{"Content-Type": {"application/json"}},
					Body: io.NopCloser(strings.NewReader(`{"access_token":"unused","id_token":"` + idToken + `"}`))}, nil
			})}
			subject, email, err := g.identity(context.Background(), "test-code", verifier)
			if tc.want {
				if err != nil || subject != "google-user" || email != "owner@example.com" {
					t.Fatalf("identity = %q, %q, %v", subject, email, err)
				}
			} else if err == nil {
				t.Fatal("invalid identity was accepted")
			}
		})
	}
}

func signedGoogleTestToken(t *testing.T, key *rsa.PrivateKey, claims map[string]any) string {
	t.Helper()
	payload, err := json.Marshal(claims)
	if err != nil {
		t.Fatal(err)
	}
	unsigned := base64.RawURLEncoding.EncodeToString([]byte(`{"alg":"RS256"}`)) + "." + base64.RawURLEncoding.EncodeToString(payload)
	hash := sha256.Sum256([]byte(unsigned))
	signature, err := rsa.SignPKCS1v15(rand.Reader, key, crypto.SHA256, hash[:])
	if err != nil {
		t.Fatal(err)
	}
	return unsigned + "." + base64.RawURLEncoding.EncodeToString(signature)
}

type googleTestTransport func(*http.Request) (*http.Response, error)

func (t googleTestTransport) RoundTrip(r *http.Request) (*http.Response, error) {
	return t(r)
}

func TestGoogleLinkRequiresTicketForMatchingEmail(t *testing.T) {
	h := &Handler{google: newGoogleLogin(Options{
		GoogleClientID: "test-client", GoogleClientSecret: "test-secret",
	})}
	payload := base64.RawURLEncoding.EncodeToString([]byte(`{"user_id":"current-user","email":"owner@example.com","subject":"google-user"}`))
	expires := time.Now().Add(time.Minute)
	valid := h.google.seal(googleLinkCookie, payload, expires)

	for _, tc := range []struct {
		name   string
		cookie string
		status int
	}{
		{"missing", "", http.StatusGone},
		{"tampered", valid + "invalid", http.StatusGone},
		{"expired", h.google.seal(googleLinkCookie, payload, time.Now().Add(-time.Minute)), http.StatusGone},
		{"wrong purpose", h.google.seal(googleFlowCookie, payload, expires), http.StatusGone},
		{"wrong email", valid, http.StatusUnauthorized},
	} {
		t.Run(tc.name, func(t *testing.T) {
			body := strings.NewReader(`{"email":"other@example.com","password":"password"}`)
			r := httptest.NewRequest(http.MethodPost, "/api/auth/google/link", body)
			if tc.cookie != "" {
				r.AddCookie(&http.Cookie{Name: googleLinkCookie, Value: tc.cookie})
			}
			w := httptest.NewRecorder()
			h.googleLink(w, r)
			if w.Code != tc.status {
				t.Fatalf("status = %d, want %d", w.Code, tc.status)
			}
		})
	}
}
