package garage

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgtype"
)

func TestGuestVehiclePreservesZeroMileageAndVIN(t *testing.T) {
	const payload = `{
		"submissionId":"01234567-89ab-cdef-0123-456789abcdef",
		"make":" Toyota ","model":"Corolla","year":2009,"currentMileageKm":0,"vin":"i / 7"
	}`
	var submission guestVehicleSubmission
	if err := json.Unmarshal([]byte(payload), &submission); err != nil {
		t.Fatal(err)
	}
	if err := submission.validate(); err != nil {
		t.Fatal(err)
	}
	if submission.Make != "Toyota" || submission.CurrentMileageKm == nil || *submission.CurrentMileageKm != 0 {
		t.Fatalf("unexpected submission: %+v", submission)
	}
	result, err := json.Marshal(guestVehicleRow{guestVehicleFields: submission.guestVehicleFields})
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(result), `"currentMileageKm":0`) || !strings.Contains(string(result), `"vin":"i / 7"`) || strings.Contains(string(result), `"submissionId"`) {
		t.Fatalf("unexpected response: %s", result)
	}
}

func TestGuestVehicleOptionalYear(t *testing.T) {
	const payload = `{
		"submissionId":"01234567-89ab-cdef-0123-456789abcdef",
		"make":"Toyota","model":"Corolla"
	}`
	var submission guestVehicleSubmission
	if err := json.Unmarshal([]byte(payload), &submission); err != nil {
		t.Fatal(err)
	}
	if err := submission.validate(); err != nil {
		t.Fatal(err)
	}
	result, err := json.Marshal(guestVehicleRow{guestVehicleFields: submission.guestVehicleFields})
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(result), `"year"`) || strings.Contains(string(result), `"fuelType"`) {
		t.Fatalf("unexpected response: %s", result)
	}
	invalidYear := minYear - 1
	submission.Year = &invalidYear
	if err := submission.validate(); err == nil {
		t.Fatal("expected an out-of-range year to be rejected")
	}
}

func TestGuestVehicleListRequiresPermission(t *testing.T) {
	h := NewHandler(nil, nil, false)
	r := httptest.NewRequest(http.MethodGet, "/api/garage/guest-vehicles", nil)
	w := httptest.NewRecorder()
	h.listGuestVehicles(w, r)
	if w.Code != http.StatusNotFound || w.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("unexpected response: %d, %v", w.Code, w.Header())
	}
}

func TestGuestVehicleCardRequiresPermission(t *testing.T) {
	h := NewHandler(nil, nil, false)
	mux := http.NewServeMux()
	h.Routes(mux, func(next http.Handler) http.Handler { return next })
	for _, path := range []string{
		"/api/garage/guest-vehicles/42",
		"/api/garage/vehicles/01234567-89ab-cdef-0123-456789abcdef",
	} {
		t.Run(path, func(t *testing.T) {
			r := httptest.NewRequest(http.MethodGet, path, nil)
			w := httptest.NewRecorder()
			mux.ServeHTTP(w, r)
			if w.Code != http.StatusNotFound || w.Header().Get("Cache-Control") != "no-store" {
				t.Fatalf("unexpected response: %d, %v", w.Code, w.Header())
			}
		})
	}
}

func TestGuestJournalRoundTrip(t *testing.T) {
	const payload = `{
		"submissionId":"01234567-89ab-cdef-0123-456789abcdef", "revision":1,
		"garage":{
			"vehicles":[{
				"id":"id-1690000000000-car", "name":"Toyota Corolla", "make":"Toyota", "model":"Corolla",
				"units":"km", "currentMileageKm":0, "createdAt":"2026-11-01", "updatedAt":"2026-11-30"
			}],
			"events":[{
				"id":"id-1690000000001-note", "vehicleId":"id-1690000000000-car",
				"type":"observation", "date":"2026-11-30", "notes":"Проверить шум"
			}]
		}
	}`
	var submission guestJournalSubmission
	if err := json.Unmarshal([]byte(payload), &submission); err != nil {
		t.Fatal(err)
	}
	if err := submission.validate(); err != nil {
		t.Fatal(err)
	}
	codec := pgtype.NewMap()
	encoded, err := codec.Encode(pgtype.JSONBOID, pgtype.TextFormatCode, submission.Garage, nil)
	if err != nil {
		t.Fatal(err)
	}
	var loaded *Garage
	if err := codec.Scan(pgtype.JSONBOID, pgtype.TextFormatCode, encoded, &loaded); err != nil {
		t.Fatal(err)
	}
	if loaded == nil || len(loaded.Events) != 1 || len(loaded.Vehicles) != 1 {
		t.Fatalf("journal lost records: %+v", loaded)
	}
	event, vehicle := loaded.Events[0], loaded.Vehicles[0]
	if event.VehicleID != vehicle.ID || event.Notes == nil || *event.Notes != "Проверить шум" || event.ComponentIDs == nil {
		t.Fatalf("journal lost note data: %+v", event)
	}
	if vehicle.Year != nil || vehicle.CurrentMileageKm == nil || *vehicle.CurrentMileageKm != 0 {
		t.Fatalf("journal lost optional values: %+v", vehicle)
	}
	if err := codec.Scan(pgtype.JSONBOID, pgtype.TextFormatCode, nil, &loaded); err != nil || loaded != nil {
		t.Fatalf("old submission should have no snapshot: %+v, %v", loaded, err)
	}
	submission.Garage.Events[0].VehicleID = "id-1690000000002-other"
	if err := submission.validate(); err == nil {
		t.Fatal("accepted an event for a different car")
	}
}
