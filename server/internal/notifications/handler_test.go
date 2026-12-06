package notifications

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/DeviFox/carfolio/server/internal/auth"
	"github.com/DeviFox/carfolio/server/internal/db"
	"github.com/DeviFox/carfolio/server/internal/httpx"
	webpush "github.com/SherClockHolmes/webpush-go"
)

func TestPushRoutesRequireAuthentication(t *testing.T) {
	mux := http.NewServeMux()
	NewHandler(nil, nil, nil).Routes(mux, new(auth.Handler).RequireUser)
	w := httptest.NewRecorder()
	mux.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/push/config", nil))
	if w.Code != http.StatusOK || strings.TrimSpace(w.Body.String()) != `{"publicKey":""}` {
		t.Errorf("public push configuration returned %d (%s)", w.Code, w.Body)
	}
	for _, route := range [][2]string{
		{http.MethodGet, "/api/push/subscription"},
		{http.MethodPut, "/api/push/subscription"},
		{http.MethodDelete, "/api/push/subscription"},
		{http.MethodPost, "/api/push/test"},
		{http.MethodGet, "/api/push/preferences"},
		{http.MethodPut, "/api/push/preferences"},
	} {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest(route[0], route[1], nil))
		if w.Code != http.StatusUnauthorized {
			t.Errorf("%s %s returned %d for guest", route[0], route[1], w.Code)
		}
	}
}

func TestPushSubscriptionAndPreferencesPostgres(t *testing.T) {
	databaseURL := os.Getenv("CARFOLIO_PUSH_TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("set CARFOLIO_PUSH_TEST_DATABASE_URL to run with PostgreSQL")
	}
	pool, err := db.Connect(t.Context(), databaseURL)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	if err := db.Migrate(t.Context(), pool, log); err != nil {
		t.Fatal(err)
	}
	authStore := auth.NewStore(pool)
	newSession := func(role string) (string, string) {
		t.Helper()
		session := fmt.Sprintf("web-push-%s-%d", role, time.Now().UnixNano())
		user, err := authStore.UserByGoogle(t.Context(), session, session+"@example.com")
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() {
			ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
			defer cancel()
			if _, err := pool.Exec(ctx, "DELETE FROM users WHERE id = $1", user.ID); err != nil {
				t.Error(err)
			}
		})
		hash := sha256.Sum256([]byte(session))
		if err := authStore.CreateSession(t.Context(), hash[:], user.ID); err != nil {
			t.Fatal(err)
		}
		return session, user.ID
	}
	owner, ownerID := newSession("owner")
	other, otherID := newSession("other")
	const origin = "https://carvisio.example"
	authHandler, err := auth.NewHandler(authStore, nil, log, auth.Options{AppURL: origin})
	if err != nil {
		t.Fatal(err)
	}
	privateKey, publicKey, err := webpush.GenerateVAPIDKeys()
	if err != nil {
		t.Fatal(err)
	}
	sender, err := NewSender(publicKey, privateKey, origin)
	if err != nil {
		t.Fatal(err)
	}
	pushStatus := http.StatusCreated
	sender.client.Transport = roundTripFunc(func(*http.Request) (*http.Response, error) {
		return &http.Response{StatusCode: pushStatus, Body: http.NoBody}, nil
	})
	mux := http.NewServeMux()
	NewHandler(pool, sender, log).Routes(mux, authHandler.RequireUser)
	api := httpx.CheckOrigin([]string{origin}, mux)
	request := func(method, path, body, session, requestOrigin string, want int) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("Origin", requestOrigin)
		req.AddCookie(&http.Cookie{Name: "carvisio_session", Value: session})
		w := httptest.NewRecorder()
		api.ServeHTTP(w, req)
		if w.Code != want {
			t.Fatalf("%s %s got %d, want %d (%s)", method, path, w.Code, want, w.Body)
		}
		return w
	}

	const prefsPath = "/api/push/preferences"
	readPrefs := func(session string) preferences {
		t.Helper()
		w := request(http.MethodGet, prefsPath, "", session, origin, http.StatusOK)
		var got preferences
		if err := json.Unmarshal(w.Body.Bytes(), &got); err != nil {
			t.Fatal(err)
		}
		return got
	}
	defaults := preferences{Replacement: true, Plans: true, Mileage: true, MileageDays: 14}
	if got := readPrefs(owner); got != defaults {
		t.Fatalf("unexpected defaults: %+v", got)
	}
	changes := fmt.Sprintf(`{"userId":"%s","replacement":false,"plans":true,"mileage":true,"mileageDays":30,"family":true}`, ownerID)
	request(http.MethodPut, prefsPath, changes, owner, "https://another.example", http.StatusForbidden)
	request(http.MethodPut, prefsPath, changes, other, origin, http.StatusConflict)
	request(http.MethodPut, prefsPath, changes, owner, origin, http.StatusOK)
	if got := readPrefs(owner); got != (preferences{Plans: true, Mileage: true, MileageDays: 30, Family: true}) {
		t.Errorf("preferences not saved: %+v", got)
	}
	if got := readPrefs(other); got != defaults {
		t.Errorf("preferences affected another account: %+v", got)
	}

	_, subscriptionKey, err := webpush.GenerateVAPIDKeys()
	if err != nil {
		t.Fatal(err)
	}
	const subPath = "/api/push/subscription"
	const testPath = "/api/push/test"
	const ownerInstallation = "783f29c2-aed9-4c0c-ba66-a0dfdd0bffcf"
	const otherInstallation = "a580cbde-8b5a-4028-b538-666e47eccd8e"
	subscription := fmt.Sprintf(`{"userId":"%s","installationId":"%s","endpoint":"https://fcm.googleapis.com/fcm/send/reference-%d","keys":{"p256dh":"%s","auth":"AAAAAAAAAAAAAAAAAAAAAA"},"locale":"en","timeZone":"Asia/Novosibirsk"}`, ownerID, ownerInstallation, time.Now().UnixNano(), subscriptionKey)
	body := fmt.Sprintf(`{"installationId":"%s"}`, ownerInstallation)
	statusPath := subPath + "?installationId=" + ownerInstallation
	request(http.MethodPut, subPath, subscription, other, origin, http.StatusConflict)
	request(http.MethodPut, subPath, subscription, owner, origin, http.StatusNoContent)
	request(http.MethodDelete, subPath, body, other, origin, http.StatusNoContent)
	request(http.MethodPost, testPath, body, other, origin, http.StatusNotFound)
	request(http.MethodPost, testPath, body, owner, origin, http.StatusNoContent)
	request(http.MethodPost, testPath, body, owner, origin, http.StatusTooManyRequests)
	if w := request(http.MethodGet, statusPath, "", owner, origin, http.StatusOK); !strings.Contains(w.Body.String(), "true") {
		t.Error("active subscription disappeared")
	}
	replacement := strings.NewReplacer(ownerInstallation, otherInstallation, ownerID, otherID).Replace(subscription)
	request(http.MethodPut, subPath, replacement, other, origin, http.StatusNoContent)
	if w := request(http.MethodGet, statusPath, "", owner, origin, http.StatusOK); !strings.Contains(w.Body.String(), "false") {
		t.Error("reassigned endpoint remained active on the previous account")
	}
	pushStatus = http.StatusGone
	body = fmt.Sprintf(`{"installationId":"%s"}`, otherInstallation)
	request(http.MethodPost, testPath, body, other, origin, http.StatusGone)
	if w := request(http.MethodGet, subPath+"?installationId="+otherInstallation, "", other, origin, http.StatusOK); !strings.Contains(w.Body.String(), "false") {
		t.Error("expired endpoint remained active")
	}
}
