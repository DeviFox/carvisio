package garage

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"

	"github.com/DeviFox/carfolio/server/internal/auth"
	"github.com/DeviFox/carfolio/server/internal/httpx"
	"github.com/jackc/pgx/v5"
)

type guestJournalSubmission struct {
	SubmissionID string `json:"submissionId"`
	Revision     int64  `json:"revision"`
	Garage       Garage `json:"garage"`
}

func (s *guestJournalSubmission) validate() error {
	if !isUUID(s.SubmissionID) || s.Revision < 1 || s.Revision > 1<<53-1 {
		return errors.New("invalid submission ID or revision")
	}
	g := &s.Garage
	if len(g.Vehicles) != 1 || g.count() > maxRecords {
		return errors.New("expected one vehicle and its journal")
	}
	car := &g.Vehicles[0]
	car.Make = strings.TrimSpace(car.Make)
	car.Model = strings.TrimSpace(car.Model)
	if car.Make == "" || car.Model == "" || (isUUID(car.ID) && car.ID != s.SubmissionID) {
		return errors.New("invalid vehicle")
	}
	for i := range g.Events {
		if g.Events[i].Date == "" || g.Events[i].VehicleID != car.ID {
			return fmt.Errorf("invalid event at index %d", i)
		}
		g.Events[i].ComponentIDs = emptyIfNil(g.Events[i].ComponentIDs)
	}

	v := checker{allowLegacyIDs: true}
	g.validate(&v)
	return v.err
}

func (h *Handler) saveGuestJournal(w http.ResponseWriter, r *http.Request) {
	if !h.guestJournalLimiter.Allow(httpx.ClientIP(r, h.trustProxy)) {
		httpx.Error(w, http.StatusTooManyRequests, "too many submissions")
		return
	}
	var submission guestJournalSubmission
	err := httpx.ReadJSONWith(w, r, &submission, httpx.ReadOptions{MaxBytes: 2 << 20, AllowUnknownFields: true})
	if err == nil {
		err = submission.validate()
	}
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	if err := h.store.saveGuestJournal(r.Context(), submission); err != nil {
		h.serverError(w, "save guest journal", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Store) saveGuestJournal(ctx context.Context, g guestJournalSubmission) error {
	v := g.Garage.Vehicles[0]
	_, err := s.db.Exec(ctx, `
		INSERT INTO guest_vehicle_submissions
			(submission_id, make, model, year, fuel_type, engine, body_type, vin, current_mileage_km, garage, garage_revision)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11)
		ON CONFLICT (submission_id) DO UPDATE SET
			make = excluded.make, model = excluded.model, year = excluded.year,
			fuel_type = excluded.fuel_type, engine = excluded.engine, body_type = excluded.body_type,
			vin = excluded.vin, current_mileage_km = excluded.current_mileage_km,
			garage = excluded.garage, garage_revision = excluded.garage_revision
		WHERE guest_vehicle_submissions.garage_revision < excluded.garage_revision`,
		g.SubmissionID, v.Make, v.Model, v.Year, v.FuelType, v.Engine, v.BodyType, v.VIN, v.CurrentMileageKm, g.Garage, g.Revision)
	return err
}

func (h *Handler) loadGuestVehicle(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	user := auth.UserFrom(r.Context())
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if !user.CanViewOtherVehicles || err != nil || id < 1 {
		httpx.Error(w, http.StatusNotFound, "vehicle not found")
		return
	}
	g, err := h.store.loadGuestVehicle(r.Context(), &id, nil)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.Error(w, http.StatusNotFound, "vehicle not found")
		return
	}
	if err != nil {
		h.serverError(w, "load guest vehicle", err)
		return
	}
	h.log.Info("admin viewed guest vehicle", "user", user.ID, "vehicle", id)
	httpx.WriteJSON(w, http.StatusOK, g)
}

func (s *Store) loadGuestVehicle(ctx context.Context, rowID *int64, lookupID *string) (Garage, error) {
	var g *Garage
	var row guestVehicleRow
	var submissionID string
	err := s.db.QueryRow(ctx, `
		SELECT submission_id::text, make, model, year, fuel_type, engine, body_type, vin,
			current_mileage_km, received_at, garage
		FROM guest_vehicle_submissions
		WHERE id = $1 OR vehicle_id = $2 OR submission_id = $2
		ORDER BY (vehicle_id = $2) DESC NULLS LAST
		LIMIT 1`, rowID, lookupID).
		Scan(&submissionID, &row.Make, &row.Model, &row.Year, &row.FuelType, &row.Engine,
			&row.BodyType, &row.VIN, &row.CurrentMileageKm, &row.ReceivedAt, &g)
	if err != nil {
		return Garage{}, err
	}
	if g == nil {
		// Submissions from older clients only have the car's basic fields.
		g = &Garage{Vehicles: []Vehicle{{
			ID: submissionID, Name: row.Make + " " + row.Model, Make: row.Make, Model: row.Model,
			Year: row.Year, FuelType: row.FuelType, Engine: row.Engine, BodyType: row.BodyType,
			VIN: row.VIN, CurrentMileageKm: row.CurrentMileageKm, Units: "km",
			CreatedAt: Instant(row.ReceivedAt), UpdatedAt: Instant(row.ReceivedAt),
		}}}
	}
	g.Systems = emptyIfNil(g.Systems)
	g.Components = emptyIfNil(g.Components)
	g.InstalledParts = emptyIfNil(g.InstalledParts)
	g.Events = emptyIfNil(g.Events)
	g.MileageHistory = emptyIfNil(g.MileageHistory)
	g.Inspections = emptyIfNil(g.Inspections)
	g.Reminders = emptyIfNil(g.Reminders)
	return *g, nil
}

func emptyIfNil[T any](items []T) []T {
	if items == nil {
		return []T{}
	}
	return items
}
