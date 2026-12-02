package auth

import (
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/DeviFox/carfolio/server/internal/db"
	"github.com/coreos/go-oidc/v3/oidc"
)

func TestGoogleLinkPostgres(t *testing.T) {
	databaseURL := os.Getenv("CARFOLIO_AUTH_TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("set CARFOLIO_AUTH_TEST_DATABASE_URL to an empty PostgreSQL database")
	}
	pool, err := db.Connect(t.Context(), databaseURL)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	if err := db.Migrate(t.Context(), pool, log); err != nil {
		t.Fatal(err)
	}
	const clientID, email, passwordText = "test-client", "google-link-owner@example.com", "correct-carfolio-password"
	opts := Options{AppURL: "http://localhost:3017", GoogleClientID: clientID, GoogleClientSecret: "test-secret",
		GoogleRedirectURI: "http://localhost:8080/api/auth/google/callback"}
	h, err := NewHandler(NewStore(pool), nil, log, opts)
	if err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	h.Routes(mux)
	request := func(method, path, body string, cookies ...*http.Cookie) *http.Response {
		t.Helper()
		r := httptest.NewRequest(method, path, strings.NewReader(body))
		for _, cookie := range cookies {
			r.AddCookie(cookie)
		}
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		return w.Result()
	}
	cookieFrom := func(response *http.Response, name string) *http.Cookie {
		t.Helper()
		for _, cookie := range response.Cookies() {
			if cookie.Name == name {
				return cookie
			}
		}
		t.Fatalf("expected cookie %q in response %d", name, response.StatusCode)
		return nil
	}
	accountFrom := func(response *http.Response, status int) User {
		t.Helper()
		defer response.Body.Close()
		if response.StatusCode != status {
			t.Fatalf("status = %d, want %d", response.StatusCode, status)
		}
		var account User
		if err := json.NewDecoder(response.Body).Decode(&account); err != nil || account.ID == "" {
			t.Fatalf("expected account JSON, got %v, %v", account, err)
		}
		return account
	}

	credentials := `{"email":"` + email + `","password":"` + passwordText + `"}`
	original := accountFrom(request(http.MethodPost, "/api/auth/register", credentials), http.StatusCreated)
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	h.google.verifier = oidc.NewVerifier("https://accounts.google.com", &oidc.StaticKeySet{PublicKeys: []crypto.PublicKey{&key.PublicKey}}, &oidc.Config{ClientID: clientID})

	googleCallback := func(subject, googleEmail string) *http.Response {
		t.Helper()
		start := request(http.MethodGet, "/api/auth/google/start", "")
		authURL, err := url.Parse(start.Header.Get("Location"))
		if err != nil || start.StatusCode != http.StatusSeeOther {
			t.Fatalf("unexpected OAuth start: %d %v", start.StatusCode, err)
		}
		idToken := signedGoogleTestToken(t, key, map[string]any{
			"iss": "https://accounts.google.com", "aud": clientID, "sub": subject,
			"nonce": authURL.Query().Get("nonce"), "email": googleEmail, "email_verified": true,
			"iat": time.Now().Unix(), "exp": time.Now().Add(time.Minute).Unix(),
		})
		h.google.client = &http.Client{Transport: googleTestTransport(func(*http.Request) (*http.Response, error) {
			return &http.Response{StatusCode: http.StatusOK, Header: http.Header{"Content-Type": {"application/json"}},
				Body: io.NopCloser(strings.NewReader(`{"access_token":"unused","id_token":"` + idToken + `"}`))}, nil
		})}
		return request(http.MethodGet, "/api/auth/google/callback?code=test-code&state="+authURL.Query().Get("state"), "", cookieFrom(start, googleFlowCookie))
	}

	const newEmail = "google-new@example.com"
	newGoogleSignIn := googleCallback("google-new", newEmail)
	if newGoogleSignIn.StatusCode != http.StatusSeeOther || newGoogleSignIn.Header.Get("Location") != opts.AppURL+"/login/" {
		t.Fatalf("expected new Google account sign-in, got %d %q", newGoogleSignIn.StatusCode, newGoogleSignIn.Header.Get("Location"))
	}
	newSession := cookieFrom(newGoogleSignIn, cookieName)
	if me := accountFrom(request(http.MethodGet, "/api/me", "", newSession), http.StatusOK); me.Email != newEmail || me.ID == original.ID {
		t.Fatal("Google sign-in did not create an account for the verified email")
	}

	callback := googleCallback("google-owner", email)
	if callback.StatusCode != http.StatusSeeOther || callback.Header.Get("Location") != opts.AppURL+"/login/?google=email_taken&showGoogle=1" {
		t.Fatalf("expected linking prompt, got %d %q", callback.StatusCode, callback.Header.Get("Location"))
	}
	linkCookie := cookieFrom(callback, googleLinkCookie)
	wrongPassword := request(http.MethodPost, "/api/auth/google/link", `{"email":"`+email+`","password":"wrong-password"}`, linkCookie)
	if wrongPassword.StatusCode != http.StatusUnauthorized {
		t.Fatalf("wrong password returned %d", wrongPassword.StatusCode)
	}
	linkedResponse := request(http.MethodPost, "/api/auth/google/link", credentials, linkCookie)
	linked := accountFrom(linkedResponse, http.StatusOK)
	if linked.ID != original.ID || cookieFrom(linkedResponse, googleLinkCookie).MaxAge != -1 {
		t.Fatal("link must retain original account ID and clear the pending cookie")
	}
	googleSignIn := googleCallback("google-owner", email)
	if googleSignIn.StatusCode != http.StatusSeeOther || googleSignIn.Header.Get("Location") != opts.AppURL+"/login/" {
		t.Fatalf("expected Google sign-in, got %d %q", googleSignIn.StatusCode, googleSignIn.Header.Get("Location"))
	}
	googleSession := cookieFrom(googleSignIn, cookieName)
	if me := accountFrom(request(http.MethodGet, "/api/me", "", googleSession), http.StatusOK); me.ID != original.ID {
		t.Fatal("Google session belongs to a different account")
	}
	if signedIn := accountFrom(request(http.MethodPost, "/api/auth/login", credentials), http.StatusOK); signedIn.ID != original.ID {
		t.Fatal("password session belongs to a different account")
	}
	conflictCallback := googleCallback("different-google-subject", email)
	conflict := request(http.MethodPost, "/api/auth/google/link", credentials, cookieFrom(conflictCallback, googleLinkCookie))
	if conflict.StatusCode != http.StatusConflict {
		t.Fatalf("replacing an existing link returned %d", conflict.StatusCode)
	}
}
