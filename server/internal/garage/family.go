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

type familyVehicleCard struct {
	familyCard
	Year             *int            `json:"year,omitempty"`
	BodyType         *string         `json:"bodyType,omitempty"`
	CurrentMileageKm *Km             `json:"currentMileageKm,omitempty"`
	HealthInputs     json.RawMessage `json:"healthInputs"`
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
		"GET /api/family/invites/{id}":           h.familyInviteStatus,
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
	rows, err := h.store.db.Query(ctx, `
		SELECT a.id, v.name, v.make, v.model, v.year, v.body_type, v.current_mileage_km, h.inputs
		FROM family_vehicle_access a
		JOIN vehicles v ON (v.user_id, v.id) = (a.owner_id, a.vehicle_id)
		CROSS JOIN LATERAL (
			SELECT COALESCE(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
				'name', c.name,
				'condition', i.condition,
				'part', p.resource
			)) ORDER BY c.system_id, c.name, c.id), '[]'::jsonb) AS inputs
			FROM components c
			LEFT JOIN LATERAL (
				SELECT jsonb_build_object(
					'installedAtMileageKm', p.installed_at_mileage_km,
					'installedAtDate', p.installed_at_date::text,
					'expectedLifeKm', p.expected_life_km,
					'expectedLifeDays', p.expected_life_days
				) AS resource
				FROM installed_parts p
				WHERE p.user_id = c.user_id AND p.component_id = c.id
				  AND p.removed_at_date IS NULL AND COALESCE(p.removed_at_mileage_km, 0) = 0
				ORDER BY COALESCE(p.installed_at_mileage_km, 0) DESC, p.installed_at_date DESC NULLS LAST, p.id
				LIMIT 1
			) p ON true
			LEFT JOIN LATERAL (
				SELECT i.condition
				FROM inspections i
				WHERE i.user_id = c.user_id AND i.component_id = c.id
				ORDER BY i.date DESC, i.id
				LIMIT 1
			) i ON true
			WHERE c.user_id = a.owner_id AND c.vehicle_id = a.vehicle_id AND NOT c.is_archived
		) h
		WHERE a.member_id = $1 ORDER BY v.name, a.id`, user.ID)
	if err != nil {
		h.familyError(w, err)
		return
	}
	vehicles, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (familyVehicleCard, error) {
		var card familyVehicleCard
		err := row.Scan(&card.ID, &card.Name, &card.Make, &card.Model, &card.Year, &card.BodyType, &card.CurrentMileageKm, &card.HealthInputs)
		return card, err
	})
	if err != nil {
		h.familyError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, struct {
		Vehicles []familyVehicleCard `json:"vehicles"`
	}{emptyIfNil(vehicles)})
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

func (h *Handler) familyInviteStatus(w http.ResponseWriter, r *http.Request) {
	id, ok := familyPathID(w, r)
	if !ok {
		return
	}
	var accepted, pending bool
	var token *string
	err := h.store.db.QueryRow(r.Context(), `
		SELECT EXISTS (
			SELECT 1 FROM family_vehicle_access WHERE owner_id = $1 AND vehicle_id = $2
		), invite.expires_at IS NOT NULL, invite.pending_token
		FROM (SELECT 1) AS status
		LEFT JOIN LATERAL (
			SELECT expires_at, pending_token FROM family_vehicle_invites
			WHERE owner_id = $1 AND vehicle_id = $2 AND access_id IS NULL AND expires_at > now()
			ORDER BY (pending_token IS NOT NULL) DESC, expires_at DESC
			LIMIT 1
		) invite ON true`, auth.UserFrom(r.Context()).ID, id).Scan(&accepted, &pending, &token)
	if err != nil {
		h.familyError(w, err)
		return
	}
	state := "unshared"
	switch {
	case accepted:
		state, token = "shared", nil
	case pending:
		state = "pending"
	}
	httpx.WriteJSON(w, http.StatusOK, struct {
		State string  `json:"state"`
		Token *string `json:"token,omitempty"`
	}{state, token})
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
	token := base64.RawURLEncoding.EncodeToString(raw[:])
	err := pgx.BeginFunc(ctx, h.store.db, func(tx pgx.Tx) error {
		if err := lockGarage(ctx, tx, user.ID); err != nil {
			return err
		}
		// Retrying an interrupted request or clicking from another tab
		// returns the same pending link.
		var existing string
		err := tx.QueryRow(ctx, `
			SELECT pending_token FROM family_vehicle_invites
			WHERE owner_id = $1 AND vehicle_id = $2 AND access_id IS NULL
			  AND expires_at > now() AND pending_token IS NOT NULL
			ORDER BY expires_at DESC LIMIT 1`, user.ID, id).Scan(&existing)
		if err == nil {
			token = existing
			return nil
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		tag, err := tx.Exec(ctx, `
			INSERT INTO family_vehicle_invites (token_hash, owner_id, vehicle_id, pending_token)
			SELECT $1, v.user_id, v.id, $4 FROM vehicles v
			WHERE (v.user_id, v.id) = ($2, $3)`, hash[:], user.ID, id, token)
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
	}{token})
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
	err := h.store.db.QueryRow(r.Context(), `
		SELECT v.name, v.make, v.model
		FROM family_vehicle_invites i
		JOIN vehicles v ON (v.user_id, v.id) = (i.owner_id, i.vehicle_id)
		LEFT JOIN family_vehicle_access a ON a.id = i.access_id
		WHERE i.token_hash = $1 AND i.expires_at > now() AND i.owner_id <> $2
		  AND (i.access_id IS NULL OR a.member_id = $2)`, hash, auth.UserFrom(r.Context()).ID).
		Scan(&card.Name, &card.Make, &card.Model)
	if err != nil {
		h.familyError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, struct {
		Vehicle familyCard `json:"vehicle"`
	}{card})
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
		_, err := tx.Exec(ctx, `UPDATE family_vehicle_invites SET access_id = $2, pending_token = NULL WHERE token_hash = $1`, hash, accessID)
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
