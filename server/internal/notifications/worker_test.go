package notifications

import (
	"context"
	"io"
	"log/slog"
	"net/url"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/DeviFox/carfolio/server/internal/db"
)

func TestPushWorkerPostgres(t *testing.T) {
	databaseURL := os.Getenv("CARFOLIO_PUSH_TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("set CARFOLIO_PUSH_TEST_DATABASE_URL to run with PostgreSQL")
	}
	ctx := t.Context()
	pool, err := db.Connect(ctx, databaseURL)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	if err := db.Migrate(ctx, pool, log); err != nil {
		t.Fatal(err)
	}
	const owner = "34cef1aa-2c19-48d0-960d-2cab9d8f0001"
	const member = "34cef1aa-2c19-48d0-960d-2cab9d8f0002"
	const car = "34cef1aa-2c19-48d0-960d-2cab9d8f0030"
	const otherCar = "34cef1aa-2c19-48d0-960d-2cab9d8f0031"
	const access = "34cef1aa-2c19-48d0-960d-2cab9d8f0090"
	const reminder = "34cef1aa-2c19-48d0-960d-2cab9d8f0080"
	const part = "34cef1aa-2c19-48d0-960d-2cab9d8f0060"
	const fixture = `
INSERT INTO users (id, email, password_hash) VALUES
    ('34cef1aa-2c19-48d0-960d-2cab9d8f0001', 'push-worker-owner@example.com', ''),
    ('34cef1aa-2c19-48d0-960d-2cab9d8f0002', 'push-worker-member@example.com', '');
INSERT INTO push_subscriptions (user_id, installation_id, endpoint, p256dh, auth, locale, time_zone) VALUES
    ('34cef1aa-2c19-48d0-960d-2cab9d8f0001', '34cef1aa-2c19-48d0-960d-2cab9d8f0011', 'https://fcm.googleapis.com/fcm/send/owner', 'k', 'a', 'ru', 'UTC'),
    ('34cef1aa-2c19-48d0-960d-2cab9d8f0002', '34cef1aa-2c19-48d0-960d-2cab9d8f0012', 'https://fcm.googleapis.com/fcm/send/member', 'k', 'a', 'en', 'UTC');
INSERT INTO vehicles (user_id, id, name, make, model, current_mileage_km, units, created_at, updated_at) VALUES
    ('34cef1aa-2c19-48d0-960d-2cab9d8f0001', '34cef1aa-2c19-48d0-960d-2cab9d8f0030', 'Toyota Vitz', 'Toyota', 'Vitz', 100000, 'km', now(), now()),
    ('34cef1aa-2c19-48d0-960d-2cab9d8f0001', '34cef1aa-2c19-48d0-960d-2cab9d8f0031', 'Toyota Corolla', 'Toyota', 'Corolla', 100000, 'km', now(), now());
INSERT INTO vehicle_systems (user_id, id, vehicle_id, name, category, sort_order, is_archived) VALUES
    ('34cef1aa-2c19-48d0-960d-2cab9d8f0001', '34cef1aa-2c19-48d0-960d-2cab9d8f0040', '34cef1aa-2c19-48d0-960d-2cab9d8f0030', 'Engine', 'engine', 0, false),
    ('34cef1aa-2c19-48d0-960d-2cab9d8f0001', '34cef1aa-2c19-48d0-960d-2cab9d8f0041', '34cef1aa-2c19-48d0-960d-2cab9d8f0031', 'Engine', 'engine', 0, false);
INSERT INTO components (user_id, id, vehicle_id, system_id, name, kind, is_archived) VALUES
    ('34cef1aa-2c19-48d0-960d-2cab9d8f0001', '34cef1aa-2c19-48d0-960d-2cab9d8f0050', '34cef1aa-2c19-48d0-960d-2cab9d8f0030', '34cef1aa-2c19-48d0-960d-2cab9d8f0040', 'Моторное масло', 'consumable', false),
    ('34cef1aa-2c19-48d0-960d-2cab9d8f0001', '34cef1aa-2c19-48d0-960d-2cab9d8f0051', '34cef1aa-2c19-48d0-960d-2cab9d8f0031', '34cef1aa-2c19-48d0-960d-2cab9d8f0041', 'Filter', 'consumable', false);
INSERT INTO installed_parts (user_id, id, component_id, installed_at_mileage_km, expected_life_km, installed_at_date, expected_life_days) VALUES
    ('34cef1aa-2c19-48d0-960d-2cab9d8f0001', '34cef1aa-2c19-48d0-960d-2cab9d8f0060', '34cef1aa-2c19-48d0-960d-2cab9d8f0050', 91000, 10000, '2025-11-17', 50),
    ('34cef1aa-2c19-48d0-960d-2cab9d8f0001', '34cef1aa-2c19-48d0-960d-2cab9d8f0061', '34cef1aa-2c19-48d0-960d-2cab9d8f0051', 91000, 10000, NULL, NULL);
INSERT INTO mileage_entries (user_id, id, vehicle_id, mileage_km, date, source) VALUES
    ('34cef1aa-2c19-48d0-960d-2cab9d8f0001', '34cef1aa-2c19-48d0-960d-2cab9d8f0070', '34cef1aa-2c19-48d0-960d-2cab9d8f0030', 100000, '2025-12-30 12:00Z', 'owner'),
    ('34cef1aa-2c19-48d0-960d-2cab9d8f0001', '34cef1aa-2c19-48d0-960d-2cab9d8f0071', '34cef1aa-2c19-48d0-960d-2cab9d8f0031', 100000, '2025-12-15 12:00Z', 'service'),
    ('34cef1aa-2c19-48d0-960d-2cab9d8f0001', '34cef1aa-2c19-48d0-960d-2cab9d8f0072', '34cef1aa-2c19-48d0-960d-2cab9d8f0031', 100000, '2025-12-30 12:00Z', 'estimate');
INSERT INTO reminders (user_id, id, vehicle_id, title, due_at_date, priority, status) VALUES
    ('34cef1aa-2c19-48d0-960d-2cab9d8f0001', '34cef1aa-2c19-48d0-960d-2cab9d8f0080', '34cef1aa-2c19-48d0-960d-2cab9d8f0030', 'Шиномонтаж', '2026-01-02', 'normal', 'open');
INSERT INTO family_vehicle_access (id, owner_id, vehicle_id, member_id) VALUES
    ('34cef1aa-2c19-48d0-960d-2cab9d8f0090', '34cef1aa-2c19-48d0-960d-2cab9d8f0001', '34cef1aa-2c19-48d0-960d-2cab9d8f0030', '34cef1aa-2c19-48d0-960d-2cab9d8f0002');`
	exec := func(statement string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, statement, args...); err != nil {
			t.Fatal(err)
		}
	}
	cleanup := func() {
		_, err := pool.Exec(context.Background(), "DELETE FROM users WHERE id IN ($1, $2)", owner, member)
		if err != nil {
			t.Error(err)
		}
	}
	cleanup()
	defer cleanup()
	exec(fixture)

	type delivery struct {
		user string
		Payload
	}
	var sent []delivery
	var failNext bool
	worker := NewWorker(pool, func(_ context.Context, sub Subscription, payload Payload, _ time.Duration) error {
		if failNext && sub.UserID == owner {
			failNext = false
			return &PushRetryError{StatusCode: 429, RetryAfter: 30 * time.Minute}
		}
		sent = append(sent, delivery{sub.UserID, payload})
		return nil
	}, log)
	assertDeliveries := func(expected ...string) {
		t.Helper()
		if len(sent) != len(expected) {
			t.Fatalf("got deliveries %+v, want %v", sent, expected)
		}
		for i, want := range expected {
			link, err := url.Parse(sent[i].URL)
			if err != nil {
				t.Fatal(err)
			}
			got := sent[i].user + "/" + link.Query().Get("action") + "/" + link.Query().Get("family")
			if got != want {
				t.Fatalf("got delivery %s (%+v), want %s", got, sent[i], want)
			}
		}
		sent = nil
	}
	sweep := func(now time.Time) {
		t.Helper()
		if err := worker.dispatch(ctx, now); err != nil {
			t.Fatal(err)
		}
	}
	now := time.Date(2026, time.January, 1, 11, 0, 0, 0, time.UTC)
	sweep(now.Add(-2 * time.Hour))
	assertDeliveries()

	subs, err := worker.subscriptions(ctx, nil)
	if err != nil || len(subs) != 2 {
		t.Fatalf("get subscriptions: %+v %v", subs, err)
	}
	day := pgtype.Date{Time: now, Valid: true}
	due, err := worker.findDue(ctx, subs[0], now, day, owner+"/"+car, nil)
	if err != nil || len(due) != 2 {
		t.Fatalf("expected plan and one replacement even when both dimensions apply: %+v %v", due, err)
	}
	type claimResult struct {
		lease deliveryLease
		err   error
	}
	claims := make(chan claimResult, 2)
	for range 2 {
		go func() {
			lease, err := worker.claim(ctx, subs[0], due)
			claims <- claimResult{lease, err}
		}()
	}
	var lease deliveryLease
	for range 2 {
		result := <-claims
		if result.err != nil {
			t.Fatal(result.err)
		}
		if result.lease.id != "" {
			if lease.id != "" {
				t.Fatal("competing claims acquired two leases")
			}
			lease = result.lease
		}
	}
	if lease.count != 2 {
		t.Fatalf("one lease should cover both events: %+v", lease)
	}
	exec("UPDATE reminders SET status = 'done' WHERE user_id = $1 AND id = $2", owner, reminder)
	if err := worker.deliver(ctx, subs[0], lease, now, day); err != nil {
		t.Fatal(err)
	}
	assertDeliveries(owner + "/component/")

	exec("UPDATE reminders SET status = 'open' WHERE user_id = $1 AND id = $2", owner, reminder)
	sweep(now)
	if len(sent) != 2 || !strings.Contains(sent[1].Body, "16 дней") {
		t.Fatalf("expected completed days since the actual reading, not the 14-day preference: %+v", sent)
	}
	assertDeliveries(owner+"/plan/", owner+"/mileage/")
	sweep(now)
	assertDeliveries()

	// A changed plan date and newly exhausted part go into one push. The
	// opt-in family member gets only the category they enabled and a shared URL.
	exec("INSERT INTO push_preferences (user_id, replacement, plans, mileage, mileage_days, family) VALUES ($1, true, false, false, 14, true)", member)
	exec("UPDATE reminders SET due_at_date = '2026-01-03' WHERE user_id = $1 AND id = $2", owner, reminder)
	exec("UPDATE vehicles SET current_mileage_km = 101001 WHERE user_id = $1 AND id = $2", owner, car)
	exec("INSERT INTO mileage_entries (user_id, vehicle_id, id, mileage_km, date, source) VALUES ($1, $2, gen_random_uuid(), 101001, '2026-01-02 10:00Z', 'owner')", owner, car)
	// Confirming the same reading ends the current stale-mileage cycle.
	exec("UPDATE installed_parts SET expected_life_km = 20000 WHERE user_id = $1 AND id = '34cef1aa-2c19-48d0-960d-2cab9d8f0061'", owner)
	exec("INSERT INTO mileage_entries (user_id, vehicle_id, id, mileage_km, date, source) VALUES ($1, $2, gen_random_uuid(), 100000, '2026-01-02 10:00Z', 'owner')", owner, otherCar)
	now = now.AddDate(0, 0, 1)
	failNext = true
	sweep(now)
	assertDeliveries(member + "/component/" + access)
	sweep(now)
	assertDeliveries()
	exec("UPDATE push_deliveries SET next_attempt_at = now() WHERE user_id = $1", owner)
	sweep(now)
	if len(sent) != 1 || !strings.Contains(sent[0].Body, "Шиномонтаж") || !strings.Contains(sent[0].Body, "Моторное масло") {
		t.Fatalf("expected one grouped notification naming both issues: %+v", sent)
	}
	assertDeliveries(owner + "/attention/")

	// A finished plan drops out. The same overdue part repeats at most weekly.
	exec("UPDATE reminders SET status = 'done' WHERE user_id = $1 AND id = $2", owner, reminder)
	exec("DELETE FROM family_vehicle_access WHERE id = $1", access)
	exec("UPDATE push_deliveries SET finished_at = now() - interval '167 hours' WHERE user_id IN ($1, $2) AND right(entity_key, 8) = '/overdue'", owner, member)
	sweep(now)
	assertDeliveries()
	exec("UPDATE push_deliveries SET finished_at = now() - interval '169 hours' WHERE user_id IN ($1, $2) AND right(entity_key, 8) = '/overdue'", owner, member)
	sweep(now)
	assertDeliveries(owner + "/component/")

	// A replaced part with stale mileage cannot start a second kilometre-only
	// cycle. Only the odometer update is actionable until a reading is entered.
	exec("UPDATE installed_parts SET removed_at_date = '2026-01-02' WHERE user_id = $1 AND id = $2", owner, part)
	exec(`INSERT INTO installed_parts (user_id, id, component_id, installed_at_mileage_km, expected_life_km)
		SELECT user_id, gen_random_uuid(), component_id, 100000, 1000 FROM installed_parts WHERE user_id = $1 AND id = $2`, owner, part)
	sweep(now.AddDate(0, 0, 14))
	assertDeliveries(owner+"/mileage/", owner+"/mileage/")

	// Older imports can have a displayed odometer without reading history.
	exec("DELETE FROM mileage_entries WHERE user_id = $1 AND vehicle_id = $2", owner, otherCar)
	exec("UPDATE vehicles SET created_at = '2025-11-30' WHERE user_id = $1 AND id = $2", owner, otherCar)
	later := now.AddDate(0, 0, 14)
	sweep(later)
	if len(sent) != 1 || !strings.Contains(sent[0].Body, "47 дней") {
		t.Fatalf("expected mileage age to fall back to the vehicle creation date: %+v", sent)
	}
	assertDeliveries(owner + "/mileage/")
	sweep(later)
	assertDeliveries()

	// An actual reading starts a new alert cycle for the replacement part.
	exec(`INSERT INTO mileage_entries (user_id,vehicle_id,id,mileage_km,date,source)
		VALUES ($1,$2,gen_random_uuid(),101001,$3,'owner')`, owner, car, later.Add(-time.Hour))
	sweep(later)
	assertDeliveries(owner + "/component/")
	sweep(later)
	assertDeliveries()
}
