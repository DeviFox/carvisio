package auth

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/DeviFox/carfolio/server/internal/db"
	"github.com/DeviFox/carfolio/server/internal/mailer"
)

type loginCodeMailbox chan mailer.Message

func (m loginCodeMailbox) Send(ctx context.Context, message mailer.Message) error {
	select {
	case m <- message:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

func TestEmailCodeLoginPostgres(t *testing.T) {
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
	store := NewStore(pool)
	const email = "email-code-owner@example.com"
	user, err := store.UserByGoogle(t.Context(), "email-code-test-subject", email)
	if err != nil {
		t.Fatal(err)
	}
	mailbox := make(loginCodeMailbox, 5)
	h, err := NewHandler(store, mailbox, log, Options{AppURL: "http://localhost:3017"})
	if err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	h.Routes(mux)
	post := func(path string, body map[string]string) *httptest.ResponseRecorder {
		encoded, _ := json.Marshal(body)
		r := httptest.NewRequest(http.MethodPost, "/api/auth/email-code/"+path, strings.NewReader(string(encoded)))
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		return w
	}
	requestCode := func(address string) string {
		t.Helper()
		w := post("request", map[string]string{"email": address})
		var result struct{ Challenge string }
		if w.Code != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &result) != nil || result.Challenge == "" {
			t.Fatalf("expected challenge response, got %d %s", w.Code, w.Body)
		}
		return result.Challenge
	}
	codePattern := regexp.MustCompile(`\b[0-9]{4}\b`)
	readCode := func() string {
		t.Helper()
		select {
		case msg := <-mailbox:
			code := codePattern.FindString(msg.Body)
			if msg.To != email || code == "" || strings.Contains(msg.Body, "://") {
				t.Fatal("expected a four-digit code in a link-free message to the account address")
			}
			return code
		case <-time.After(5 * time.Second):
			t.Fatal("no login email received")
			return ""
		}
	}
	verify := func(challenge string, code string) *httptest.ResponseRecorder {
		return post("verify", map[string]string{"challenge": challenge, "code": code})
	}
	assertInvalid := func(w *httptest.ResponseRecorder) {
		t.Helper()
		if w.Code != http.StatusUnauthorized || w.Header().Get("Set-Cookie") != "" {
			t.Fatalf("expected an unauthorized response without a cookie, got %d", w.Code)
		}
	}

	unknown := requestCode("email-code-unknown@example.com")
	challenge := requestCode(strings.ToUpper(email))
	code := readCode()
	if len(unknown) != len(challenge) || unknown == challenge {
		t.Fatal("known and unknown email requests must return independent challenges of the same shape")
	}
	assertInvalid(verify(unknown, code))
	wrongCode := "0" + code[1:]
	if code == wrongCode {
		wrongCode = "1" + code[1:]
	}
	assertInvalid(verify(challenge, wrongCode))

	results := make(chan *httptest.ResponseRecorder, 2)
	for range 2 {
		go func() { results <- verify(challenge, code) }()
	}
	var session *http.Cookie
	for range 2 {
		w := <-results
		if w.Code != http.StatusOK {
			assertInvalid(w)
			continue
		}
		if session != nil {
			t.Fatal("the same login code created two sessions")
		}
		for _, cookie := range w.Result().Cookies() {
			if cookie.Name == cookieName {
				session = cookie
			}
		}
		if session == nil || !session.HttpOnly {
			t.Fatal("successful code login did not set a session cookie")
		}
	}
	if session == nil {
		t.Fatal("the valid code did not create a session")
	}
	me := httptest.NewRequest(http.MethodGet, "/api/me", nil)
	me.AddCookie(session)
	w := httptest.NewRecorder()
	mux.ServeHTTP(w, me)
	var account User
	if w.Code != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &account) != nil || account.ID != user.ID {
		t.Fatal("the session must belong to the existing account")
	}

	challenge = requestCode(email)
	code = readCode()
	wrongCode = "0" + code[1:]
	if code == wrongCode {
		wrongCode = "1" + code[1:]
	}
	for range 5 {
		assertInvalid(verify(challenge, wrongCode))
	}
	assertInvalid(verify(challenge, code))

	challenge = requestCode(email)
	code = readCode()
	if _, err := pool.Exec(t.Context(), `UPDATE email_login_codes SET expires_at = now() - interval '1 second' WHERE challenge_hash = $1`, hashToken(challenge)); err != nil {
		t.Fatal(err)
	}
	assertInvalid(verify(challenge, code))
	if w := post("request", map[string]string{"email": email}); w.Code != http.StatusTooManyRequests {
		t.Fatalf("expected the email request limit to return 429, got %d", w.Code)
	}
}
