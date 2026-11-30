package garage

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/DeviFox/carfolio/server/internal/auth"
	"github.com/DeviFox/carfolio/server/internal/httpx"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

var errFamilyPlan = errors.New("family access requires an active plan")
var errFamilyScope = errors.New("changes outside the shared vehicle")

func lockGarage(ctx context.Context, tx pgx.Tx, owner string) error {
	_, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))`, owner)
	return err
}

type familyCard struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Make  string `json:"make"`
	Model string `json:"model"`
}

type familyView struct {
	Garage  Garage `json:"garage"`
	Version string `json:"version"`
}

func garageVersion(g Garage) string {
	data, _ := json.Marshal(g)
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

func (h *Handler) familyRoutes(mux *http.ServeMux, requireUser func(http.Handler) http.Handler) {
	routes := map[string]http.HandlerFunc{
		"GET /api/family":                        h.familyList,
		"POST /api/family/invites":               h.familyCreateInvite,
		"POST /api/family/preview":               h.familyPreview,
		"POST /api/family/accept":                h.familyAccept,
		"POST /api/family/revoke":                h.familyRevoke,
		"GET /api/family/vehicles/{id}":          h.familyLoad,
		"POST /api/family/vehicles/{id}/changes": h.familyApply,
		"POST /api/family/vehicles/{id}/leave":   h.familyLeave,
	}
	for pattern, handler := range routes {
		mux.Handle(pattern, requireUser(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Cache-Control", "no-store")
			handler(w, r)
		})))
	}
}

func (h *Handler) familyError(w http.ResponseWriter, err error) {
	var pgErr *pgconn.PgError
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		httpx.Error(w, http.StatusNotFound, "family access not found")
	case errors.Is(err, errFamilyPlan):
		httpx.Error(w, http.StatusForbidden, errFamilyPlan.Error())
	case errors.Is(err, errFamilyScope):
		httpx.Error(w, http.StatusBadRequest, errFamilyScope.Error())
	case errors.Is(err, ErrConflict), errors.As(err, &pgErr) && pgErr.Code == pgForeignKeyViolation:
		httpx.Error(w, http.StatusConflict, "shared journal changed")
	default:
		h.serverError(w, "family access", err)
	}
}

func (h *Handler) familyList(w http.ResponseWriter, r *http.Request) {
	ctx, user := r.Context(), auth.UserFrom(r.Context())
	var canInvite bool
	err := h.store.db.QueryRow(ctx, `
		SELECT coalesce((SELECT can_invite FROM family_entitlements WHERE user_id = $1), false)`, user.ID).Scan(&canInvite)
	if err != nil {
		h.familyError(w, err)
		return
	}
	rows, err := h.store.db.Query(ctx, `
		SELECT a.id, v.name, v.make, v.model
		FROM family_vehicle_access a
		JOIN vehicles v ON (v.user_id, v.id) = (a.owner_id, a.vehicle_id)
		JOIN family_entitlements e ON e.user_id = a.member_id AND e.access_until > now()
		WHERE a.member_id = $1 ORDER BY v.name, a.id`, user.ID)
	if err != nil {
		h.familyError(w, err)
		return
	}
	vehicles, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (familyCard, error) {
		var card familyCard
		err := row.Scan(&card.ID, &card.Name, &card.Make, &card.Model)
		return card, err
	})
	if err != nil {
		h.familyError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, struct {
		CanInvite bool         `json:"canInvite"`
		Vehicles  []familyCard `json:"vehicles"`
	}{canInvite, emptyIfNil(vehicles)})
}

func readFamilyVehicleID(w http.ResponseWriter, r *http.Request) (string, bool) {
	var input struct {
		VehicleID string `json:"vehicleId"`
	}
	if httpx.ReadJSON(w, r, &input) != nil || !isUUID(input.VehicleID) {
		httpx.Error(w, http.StatusBadRequest, "invalid vehicle ID")
		return "", false
	}
	return strings.ToLower(input.VehicleID), true
}

func (h *Handler) familyCreateInvite(w http.ResponseWriter, r *http.Request) {
	id, ok := readFamilyVehicleID(w, r)
	if !ok {
		return
	}
	ctx, user := r.Context(), auth.UserFrom(r.Context())
	if !h.familyLimiter.Allow(user.ID) {
		httpx.Error(w, http.StatusTooManyRequests, "too many invites")
		return
	}
	var raw [32]byte
	if _, err := rand.Read(raw[:]); err != nil {
		h.familyError(w, err)
		return
	}
	hash := sha256.Sum256(raw[:])
	err := pgx.BeginFunc(ctx, h.store.db, func(tx pgx.Tx) error {
		if err := lockGarage(ctx, tx, user.ID); err != nil {
			return err
		}
		tag, err := tx.Exec(ctx, `
			INSERT INTO family_vehicle_invites (token_hash, owner_id, vehicle_id)
			SELECT $1, v.user_id, v.id FROM vehicles v
			JOIN family_entitlements e ON e.user_id = v.user_id AND e.can_invite
			WHERE (v.user_id, v.id) = ($2, $3)`, hash[:], user.ID, id)
		if err == nil && tag.RowsAffected() == 0 {
			return pgx.ErrNoRows
		}
		return err
	})
	if err != nil {
		h.familyError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, struct {
		Token string `json:"token"`
	}{base64.RawURLEncoding.EncodeToString(raw[:])})
}

func readFamilyToken(w http.ResponseWriter, r *http.Request) ([]byte, bool) {
	var input struct {
		Token string `json:"token"`
	}
	if httpx.ReadJSON(w, r, &input) == nil && len(input.Token) == 43 {
		raw, err := base64.RawURLEncoding.Strict().DecodeString(input.Token)
		if err == nil && len(raw) == 32 {
			hash := sha256.Sum256(raw)
			return hash[:], true
		}
	}
	httpx.Error(w, http.StatusNotFound, "family invite not found")
	return nil, false
}

func (h *Handler) familyPreview(w http.ResponseWriter, r *http.Request) {
	hash, ok := readFamilyToken(w, r)
	if !ok {
		return
	}
	var card familyCard
	var eligible bool
	err := h.store.db.QueryRow(r.Context(), `
		SELECT v.name, v.make, v.model, EXISTS (
			SELECT 1 FROM family_entitlements e WHERE e.user_id = $2 AND e.access_until > now()
		)
		FROM family_vehicle_invites i
		JOIN vehicles v ON (v.user_id, v.id) = (i.owner_id, i.vehicle_id)
		LEFT JOIN family_vehicle_access a ON a.id = i.access_id
		WHERE i.token_hash = $1 AND i.expires_at > now() AND i.owner_id <> $2
		  AND (i.access_id IS NULL OR a.member_id = $2)`, hash, auth.UserFrom(r.Context()).ID).
		Scan(&card.Name, &card.Make, &card.Model, &eligible)
	if err != nil {
		h.familyError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, struct {
		Vehicle  familyCard `json:"vehicle"`
		Eligible bool       `json:"eligible"`
	}{card, eligible})
}

func (h *Handler) familyAccept(w http.ResponseWriter, r *http.Request) {
	hash, ok := readFamilyToken(w, r)
	if !ok {
		return
	}
	ctx, user := r.Context(), auth.UserFrom(r.Context())
	var accessID string
	err := pgx.BeginFunc(ctx, h.store.db, func(tx pgx.Tx) error {
		var owner, vehicle string
		if err := tx.QueryRow(ctx, `SELECT owner_id, vehicle_id FROM family_vehicle_invites WHERE token_hash = $1`, hash).
			Scan(&owner, &vehicle); err != nil {
			return err
		}
		if err := lockGarage(ctx, tx, owner); err != nil {
			return err
		}
		var consumed *string
		if err := tx.QueryRow(ctx, `
			SELECT i.access_id FROM family_vehicle_invites i
			LEFT JOIN family_vehicle_access a ON a.id = i.access_id
			WHERE i.token_hash = $1 AND i.expires_at > now() AND i.owner_id <> $2
			  AND (i.access_id IS NULL OR a.member_id = $2)`, hash, user.ID).Scan(&consumed); err != nil {
			return err
		}
		var active bool
		if err := tx.QueryRow(ctx, `
			SELECT EXISTS (SELECT 1 FROM family_entitlements WHERE user_id = $1 AND access_until > now())`,
			user.ID).Scan(&active); err != nil {
			return err
		}
		if !active {
			return errFamilyPlan
		}
		if consumed != nil {
			accessID = *consumed
			return nil
		}
		if err := tx.QueryRow(ctx, `
			INSERT INTO family_vehicle_access (owner_id, vehicle_id, member_id) VALUES ($1, $2, $3)
			ON CONFLICT (owner_id, vehicle_id, member_id) DO UPDATE SET member_id = excluded.member_id
			RETURNING id`, owner, vehicle, user.ID).Scan(&accessID); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `UPDATE family_vehicle_invites SET access_id = $2 WHERE token_hash = $1`, hash, accessID)
		return err
	})
	if err != nil {
		h.familyError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, struct {
		ID string `json:"id"`
	}{accessID})
}

func (h *Handler) familyRevoke(w http.ResponseWriter, r *http.Request) {
	id, ok := readFamilyVehicleID(w, r)
	if !ok {
		return
	}
	ctx, user := r.Context(), auth.UserFrom(r.Context())
	err := pgx.BeginFunc(ctx, h.store.db, func(tx pgx.Tx) error {
		if err := lockGarage(ctx, tx, user.ID); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM family_vehicle_invites WHERE owner_id = $1 AND vehicle_id = $2`, user.ID, id); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `DELETE FROM family_vehicle_access WHERE owner_id = $1 AND vehicle_id = $2`, user.ID, id)
		return err
	})
	if err != nil {
		h.familyError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func familyAccess(ctx context.Context, tx pgx.Tx, member, access string) (owner, vehicle string, err error) {
	err = tx.QueryRow(ctx, `
		SELECT a.owner_id, a.vehicle_id FROM family_vehicle_access a
		JOIN family_entitlements e ON e.user_id = a.member_id AND e.access_until > now()
		WHERE a.id = $1 AND a.member_id = $2`, access, member).Scan(&owner, &vehicle)
	return
}

func familyPathID(w http.ResponseWriter, r *http.Request) (string, bool) {
	id := r.PathValue("id")
	if !isUUID(id) {
		httpx.Error(w, http.StatusNotFound, "family access not found")
		return "", false
	}
	return id, true
}

func (h *Handler) familyLoad(w http.ResponseWriter, r *http.Request) {
	id, ok := familyPathID(w, r)
	if !ok {
		return
	}
	ctx, user := r.Context(), auth.UserFrom(r.Context())
	var g Garage
	err := pgx.BeginTxFunc(ctx, h.store.db, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		owner, vehicle, err := familyAccess(ctx, tx, user.ID, id)
		if err != nil {
			return err
		}
		return readGarage(ctx, tx, &g, owner, &vehicle)
	})
	if err != nil {
		h.familyError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, familyView{g, garageVersion(g)})
}

func (h *Handler) familyApply(w http.ResponseWriter, r *http.Request) {
	id, ok := familyPathID(w, r)
	if !ok {
		return
	}
	var input struct {
		Version string  `json:"version"`
		Changes Changes `json:"changes"`
	}
	err := httpx.ReadJSONWith(w, r, &input, httpx.ReadOptions{MaxBytes: maxChangesBytes, AllowUnknownFields: true})
	if err == nil {
		err = input.Changes.Validate()
	}
	if err != nil || len(input.Version) != 64 {
		httpx.Error(w, http.StatusBadRequest, "invalid journal changes")
		return
	}
	ctx, user := r.Context(), auth.UserFrom(r.Context())
	var updated Garage
	var editedVehicle string
	err = pgx.BeginFunc(ctx, h.store.db, func(tx pgx.Tx) error {
		owner, _, err := familyAccess(ctx, tx, user.ID, id)
		if err != nil {
			return err
		}
		if err := lockGarage(ctx, tx, owner); err != nil {
			return err
		}
		owner, vehicle, err := familyAccess(ctx, tx, user.ID, id)
		if err != nil {
			return err
		}
		var car, whole Garage
		if err := readGarage(ctx, tx, &car, owner, &vehicle); err != nil {
			return err
		}
		if garageVersion(car) != input.Version {
			return ErrConflict
		}
		if err := readGarage(ctx, tx, &whole, owner, nil); err != nil {
			return err
		}
		if !withinFamilyVehicle(vehicle, whole, car, input.Changes) {
			return errFamilyScope
		}
		batch := &pgx.Batch{}
		queueUpserts(batch, owner, &input.Changes.Upsert, false)
		queueDeletes(batch, owner, &input.Changes.Delete)
		if err := tx.SendBatch(ctx, batch).Close(); err != nil {
			return err
		}
		var allUpdated Garage
		if err := readGarage(ctx, tx, &updated, owner, &vehicle); err != nil {
			return err
		}
		if err := readGarage(ctx, tx, &allUpdated, owner, nil); err != nil {
			return err
		}
		if !bytes.Equal(outsideFamilyVehicle(whole, car), outsideFamilyVehicle(allUpdated, updated)) {
			return errFamilyScope
		}
		editedVehicle = vehicle
		return nil
	})
	if err != nil {
		h.familyError(w, err)
		return
	}
	h.log.Info("family journal updated", "member", user.ID, "vehicle", editedVehicle)
	httpx.WriteJSON(w, http.StatusOK, familyView{updated, garageVersion(updated)})
}

func (h *Handler) familyLeave(w http.ResponseWriter, r *http.Request) {
	id, ok := familyPathID(w, r)
	if !ok {
		return
	}
	ctx, user := r.Context(), auth.UserFrom(r.Context())
	err := pgx.BeginFunc(ctx, h.store.db, func(tx pgx.Tx) error {
		var owner string
		err := tx.QueryRow(ctx, `SELECT owner_id FROM family_vehicle_access WHERE id = $1 AND member_id = $2`, id, user.ID).Scan(&owner)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		if err := lockGarage(ctx, tx, owner); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `DELETE FROM family_vehicle_access WHERE id = $1 AND member_id = $2`, id, user.ID)
		return err
	})
	if err != nil {
		h.familyError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
