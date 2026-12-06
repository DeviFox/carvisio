package notifications

import (
	"crypto/ecdh"
	"encoding/base64"
	"errors"
	"log/slog"
	"net/http"
	"regexp"
	"time"

	"github.com/DeviFox/carfolio/server/internal/auth"
	"github.com/DeviFox/carfolio/server/internal/httpx"
	"github.com/DeviFox/carfolio/server/internal/ratelimit"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Handler struct {
	db       *pgxpool.Pool
	sender   *Sender
	log      *slog.Logger
	register *ratelimit.Limiter
	test     *ratelimit.Limiter
}

func NewHandler(db *pgxpool.Pool, sender *Sender, log *slog.Logger) *Handler {
	return &Handler{
		db: db, sender: sender, log: log,
		register: ratelimit.New(20, time.Minute),
		test:     ratelimit.New(8, time.Minute),
	}
}

func (h *Handler) Routes(mux *http.ServeMux, requireUser func(http.Handler) http.Handler) {
	mux.HandleFunc("GET /api/push/config", h.config)
	mux.Handle("GET /api/push/subscription", requireUser(http.HandlerFunc(h.status)))
	mux.Handle("PUT /api/push/subscription", requireUser(http.HandlerFunc(h.subscribe)))
	mux.Handle("DELETE /api/push/subscription", requireUser(http.HandlerFunc(h.unsubscribe)))
	mux.Handle("POST /api/push/test", requireUser(http.HandlerFunc(h.sendTest)))
	mux.Handle("GET /api/push/preferences", requireUser(http.HandlerFunc(h.getPreferences)))
	mux.Handle("PUT /api/push/preferences", requireUser(http.HandlerFunc(h.putPreferences)))
}

const maxPushRequest = 4 << 10

type installationInput struct {
	InstallationID string `json:"installationId"`
}

type subscriptionInput struct {
	installationInput
	UserID   string `json:"userId"`
	Endpoint string `json:"endpoint"`
	Keys     struct {
		P256DH string `json:"p256dh"`
		Auth   string `json:"auth"`
	} `json:"keys"`
	Locale   string `json:"locale"`
	TimeZone string `json:"timeZone"`
}

var installationUUID = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)

func (in subscriptionInput) toSubscription(userID string) (Subscription, bool) {
	if !installationUUID.MatchString(in.InstallationID) {
		return Subscription{}, false
	}
	if in.Locale != "ru" && in.Locale != "en" {
		return Subscription{}, false
	}
	if in.TimeZone == "" || in.TimeZone == "Local" || len(in.TimeZone) > 80 {
		return Subscription{}, false
	}
	if _, err := time.LoadLocation(in.TimeZone); err != nil {
		return Subscription{}, false
	}
	if len(in.Keys.P256DH) > 88 || len(in.Keys.Auth) > 24 {
		return Subscription{}, false
	}
	rawPublicKey, err := decodeKey(in.Keys.P256DH)
	if err != nil {
		return Subscription{}, false
	}
	if _, err := ecdh.P256().NewPublicKey(rawPublicKey); err != nil {
		return Subscription{}, false
	}
	authSecret, err := decodeKey(in.Keys.Auth)
	if err != nil || len(authSecret) != 16 {
		return Subscription{}, false
	}
	return Subscription{
		UserID: userID, InstallationID: in.InstallationID,
		Endpoint: in.Endpoint, P256DH: base64.RawURLEncoding.EncodeToString(rawPublicKey),
		Auth: base64.RawURLEncoding.EncodeToString(authSecret), Locale: in.Locale, TimeZone: in.TimeZone,
	}, true
}

func (h *Handler) config(w http.ResponseWriter, _ *http.Request) {
	key := ""
	if h.sender != nil {
		key = h.sender.publicKey
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.WriteJSON(w, http.StatusOK, map[string]string{"publicKey": key})
}

func (h *Handler) status(w http.ResponseWriter, r *http.Request) {
	id := r.URL.Query().Get("installationId")
	if !installationUUID.MatchString(id) {
		httpx.Error(w, http.StatusBadRequest, "invalid installation")
		return
	}
	active, err := subscriptionActive(r.Context(), h.db, auth.UserFrom(r.Context()).ID, id)
	if err != nil {
		h.serverError(w, "read push subscription", err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.WriteJSON(w, http.StatusOK, map[string]bool{"active": active})
}

func (h *Handler) subscribe(w http.ResponseWriter, r *http.Request) {
	if h.sender == nil {
		httpx.Error(w, http.StatusServiceUnavailable, "push notifications are unavailable")
		return
	}
	userID := auth.UserFrom(r.Context()).ID
	if !h.register.Allow(userID) {
		w.Header().Set("Retry-After", "60")
		httpx.Error(w, http.StatusTooManyRequests, "too many subscription changes")
		return
	}
	var input subscriptionInput
	if err := httpx.ReadJSONWith(w, r, &input, httpx.ReadOptions{MaxBytes: maxPushRequest}); err != nil {
		httpx.Error(w, http.StatusBadRequest, "invalid push subscription")
		return
	}
	if input.UserID != userID {
		httpx.Error(w, http.StatusConflict, "signed-in account changed")
		return
	}
	if !validEndpoint(input.Endpoint) {
		httpx.Error(w, http.StatusUnprocessableEntity, "unsupported push endpoint")
		return
	}
	sub, valid := input.toSubscription(userID)
	if !valid {
		httpx.Error(w, http.StatusUnprocessableEntity, "invalid push subscription")
		return
	}
	switch err := saveSubscription(r.Context(), h.db, sub); {
	case errors.Is(err, errSubscriptionConflict):
		httpx.Error(w, http.StatusConflict, "push subscription conflicts with an existing subscription")
	case errors.Is(err, errSubscriptionLimit):
		httpx.Error(w, http.StatusConflict, "too many devices with push notifications enabled")
	case err != nil:
		h.serverError(w, "save push subscription", err)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

func (h *Handler) unsubscribe(w http.ResponseWriter, r *http.Request) {
	id, ok := readInstallation(w, r)
	if !ok {
		return
	}
	if err := deleteSubscription(r.Context(), h.db, auth.UserFrom(r.Context()).ID, id); err != nil {
		h.serverError(w, "delete push subscription", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) sendTest(w http.ResponseWriter, r *http.Request) {
	if h.sender == nil {
		httpx.Error(w, http.StatusServiceUnavailable, "push notifications are unavailable")
		return
	}
	id, ok := readInstallation(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	userID := auth.UserFrom(ctx).ID
	if !h.test.Allow(userID) {
		w.Header().Set("Retry-After", "60")
		httpx.Error(w, http.StatusTooManyRequests, "too many test notifications")
		return
	}
	sub, err := claimTest(ctx, h.db, userID, id)
	if errors.Is(err, pgx.ErrNoRows) {
		active, err := subscriptionActive(ctx, h.db, userID, id)
		switch {
		case err != nil:
			h.serverError(w, "check test notification cooldown", err)
		case !active:
			httpx.Error(w, http.StatusNotFound, "push subscription not found")
		default:
			w.Header().Set("Retry-After", "30")
			httpx.Error(w, http.StatusTooManyRequests, "please wait before sending another test")
		}
		return
	}
	if err != nil {
		h.serverError(w, "claim test notification", err)
		return
	}

	payload := Payload{Title: "Carvisio", Body: "Уведомления на этом устройстве работают", URL: "/", Tag: "carvisio-test"}
	if sub.Locale == "en" {
		payload.Body = "Notifications are working on this device"
		payload.URL = "/en/"
	}
	switch err := h.sender.Send(ctx, sub, payload, 5*time.Minute); {
	case errors.Is(err, ErrSubscriptionGone):
		if err := RemoveExpired(ctx, h.db, sub); err != nil {
			h.serverError(w, "remove expired push subscription", err)
			return
		}
		httpx.Error(w, http.StatusGone, "push subscription has expired")
	case err != nil:
		h.log.Warn("test notification delivery failed", "err", err)
		httpx.Error(w, http.StatusBadGateway, "could not send test notification")
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

func readInstallation(w http.ResponseWriter, r *http.Request) (string, bool) {
	var input installationInput
	err := httpx.ReadJSONWith(w, r, &input, httpx.ReadOptions{MaxBytes: maxPushRequest})
	if err != nil || !installationUUID.MatchString(input.InstallationID) {
		httpx.Error(w, http.StatusBadRequest, "invalid installation")
		return "", false
	}
	return input.InstallationID, true
}

func (h *Handler) serverError(w http.ResponseWriter, op string, err error) {
	// Database error details may contain the endpoint and keys.
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		h.log.Error("push database request failed", "op", op, "sqlstate", pgErr.Code)
	} else {
		h.log.Error("push database request failed", "op", op)
	}
	httpx.Error(w, http.StatusInternalServerError, "internal error")
}
