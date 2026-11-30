package garage

import (
	"errors"
	"log/slog"
	"net/http"
	"time"

	"github.com/DeviFox/carfolio/server/internal/auth"
	"github.com/DeviFox/carfolio/server/internal/httpx"
	"github.com/DeviFox/carfolio/server/internal/ratelimit"
	"github.com/jackc/pgx/v5"
)

// A first import carries a whole browser garage at once.
const maxChangesBytes = 16 << 20 // 16 MiB

type Handler struct {
	store               *Store
	log                 *slog.Logger
	trustProxy          bool
	guestLimiter        *ratelimit.Limiter
	familyLimiter       *ratelimit.Limiter
	guestJournalLimiter *ratelimit.Limiter
}

func NewHandler(store *Store, log *slog.Logger, trustProxy bool) *Handler {
	return &Handler{
		store: store, log: log, trustProxy: trustProxy,
		guestLimiter:        ratelimit.New(60, 15*time.Minute),
		familyLimiter:       ratelimit.New(30, time.Hour),
		guestJournalLimiter: ratelimit.New(120, time.Minute),
	}
}

// Routes registers garage endpoints and the guest vehicle submission endpoint.
func (h *Handler) Routes(mux *http.ServeMux, requireUser func(http.Handler) http.Handler) {
	h.familyRoutes(mux, requireUser)
	mux.Handle("GET /api/garage", requireUser(http.HandlerFunc(h.load)))
	mux.Handle("GET /api/garage/vehicles/{id}", requireUser(http.HandlerFunc(h.loadOtherVehicle)))
	mux.Handle("POST /api/garage/changes", requireUser(http.HandlerFunc(h.apply)))
	mux.HandleFunc("POST /api/garage/guest-vehicles", h.saveGuestVehicle)
	mux.Handle("GET /api/garage/guest-vehicles", requireUser(http.HandlerFunc(h.listGuestVehicles)))
	mux.HandleFunc("POST /api/garage/guest-vehicles/snapshot", h.saveGuestJournal)
	mux.Handle("GET /api/garage/guest-vehicles/{id}", requireUser(http.HandlerFunc(h.loadGuestVehicle)))
}

func (h *Handler) loadOtherVehicle(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	user := auth.UserFrom(r.Context())
	id := r.PathValue("id")
	if !user.CanViewOtherVehicles || !isUUID(id) {
		httpx.Error(w, http.StatusNotFound, "vehicle not found")
		return
	}

	g, err := h.store.LoadOtherVehicle(r.Context(), user.ID, id)
	guest := false
	if errors.Is(err, ErrVehicleNotFound) {
		g, err = h.store.loadGuestVehicle(r.Context(), nil, &id)
		guest = err == nil
	}
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.Error(w, http.StatusNotFound, "vehicle not found")
		return
	}
	if err != nil {
		h.serverError(w, "load other vehicle", err)
		return
	}
	h.log.Info("admin viewed vehicle", "user", user.ID, "vehicle", id, "guest", guest)
	httpx.WriteJSON(w, http.StatusOK, struct {
		Garage
		Guest bool `json:"guest,omitempty"`
	}{g, guest})
}

func (h *Handler) load(w http.ResponseWriter, r *http.Request) {
	user := auth.UserFrom(r.Context())
	g, err := h.store.Load(r.Context(), user.ID)
	if err != nil {
		h.serverError(w, "load garage", err)
		return
	}
	// The garage changes from other devices; never answer from a cache.
	w.Header().Set("Cache-Control", "no-store")
	httpx.WriteJSON(w, http.StatusOK, g)
}

func (h *Handler) apply(w http.ResponseWriter, r *http.Request) {
	user := auth.UserFrom(r.Context())
	var c Changes
	// Unknown fields are allowed: a browser may hold records written by an
	// older version of the app, and those extra fields are simply dropped.
	err := httpx.ReadJSONWith(w, r, &c, httpx.ReadOptions{MaxBytes: maxChangesBytes, AllowUnknownFields: true})
	if err == nil {
		err = c.Validate()
	}
	if err != nil {
		// Logged: a refused batch is the owner's data that didn't land.
		h.log.Warn("garage changes refused", "user", user.ID, "err", err)
		httpx.Error(w, http.StatusBadRequest, err.Error())
		return
	}

	err = h.store.Apply(r.Context(), user.ID, c)
	if errors.Is(err, ErrConflict) {
		h.log.Warn("garage write conflict", "user", user.ID, "err", err)
		httpx.Error(w, http.StatusConflict, "changes reference a record that no longer exists")
		return
	}
	if err != nil {
		h.serverError(w, "apply garage changes", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) serverError(w http.ResponseWriter, op string, err error) {
	h.log.Error("request failed", "op", op, "err", err)
	httpx.Error(w, http.StatusInternalServerError, "internal error")
}
