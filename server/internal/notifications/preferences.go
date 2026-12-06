package notifications

import (
	"context"
	"errors"
	"net/http"

	"github.com/DeviFox/carfolio/server/internal/auth"
	"github.com/DeviFox/carfolio/server/internal/httpx"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type preferences struct {
	Replacement bool `json:"replacement"`
	Plans       bool `json:"plans"`
	Mileage     bool `json:"mileage"`
	MileageDays int  `json:"mileageDays"`
	Family      bool `json:"family"`
}

func loadPreferences(ctx context.Context, db *pgxpool.Pool, userID string) (p preferences, err error) {
	err = db.QueryRow(ctx, `
		SELECT replacement, plans, mileage, mileage_days, family FROM push_preferences WHERE user_id = $1
	`, userID).Scan(&p.Replacement, &p.Plans, &p.Mileage, &p.MileageDays, &p.Family)
	if errors.Is(err, pgx.ErrNoRows) {
		return preferences{Replacement: true, Plans: true, Mileage: true, MileageDays: 14}, nil
	}
	return p, err
}

func savePreferences(ctx context.Context, db *pgxpool.Pool, userID string, p preferences) error {
	_, err := db.Exec(ctx, `
		INSERT INTO push_preferences (user_id, replacement, plans, mileage, mileage_days, family)
		VALUES ($1, $2, $3, $4, $5, $6)
		ON CONFLICT (user_id) DO UPDATE SET replacement = excluded.replacement, plans = excluded.plans,
		    mileage = excluded.mileage, mileage_days = excluded.mileage_days, family = excluded.family
	`, userID, p.Replacement, p.Plans, p.Mileage, p.MileageDays, p.Family)
	return err
}

func (h *Handler) getPreferences(w http.ResponseWriter, r *http.Request) {
	p, err := loadPreferences(r.Context(), h.db, auth.UserFrom(r.Context()).ID)
	if err != nil {
		h.serverError(w, "read push preferences", err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.WriteJSON(w, http.StatusOK, p)
}

func (h *Handler) putPreferences(w http.ResponseWriter, r *http.Request) {
	var input struct {
		UserID      string `json:"userId"`
		Replacement *bool  `json:"replacement"`
		Plans       *bool  `json:"plans"`
		Mileage     *bool  `json:"mileage"`
		MileageDays int    `json:"mileageDays"`
		Family      *bool  `json:"family"`
	}
	if err := httpx.ReadJSONWith(w, r, &input, httpx.ReadOptions{MaxBytes: maxPushRequest}); err != nil {
		httpx.Error(w, http.StatusBadRequest, "invalid push preferences")
		return
	}
	userID := auth.UserFrom(r.Context()).ID
	if input.UserID != userID {
		httpx.Error(w, http.StatusConflict, "signed-in account changed")
		return
	}
	if input.Replacement == nil || input.Plans == nil || input.Mileage == nil || input.Family == nil ||
		(input.MileageDays != 7 && input.MileageDays != 14 && input.MileageDays != 30) {
		httpx.Error(w, http.StatusUnprocessableEntity, "invalid push preferences")
		return
	}
	p := preferences{
		Replacement: *input.Replacement, Plans: *input.Plans, Mileage: *input.Mileage,
		MileageDays: input.MileageDays, Family: *input.Family,
	}
	if err := savePreferences(r.Context(), h.db, userID, p); err != nil {
		h.serverError(w, "save push preferences", err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.WriteJSON(w, http.StatusOK, p)
}
