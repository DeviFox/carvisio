package notifications

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Subscription struct {
	UserID, InstallationID, Endpoint, P256DH, Auth, Locale, TimeZone string
	CreatedAt, UpdatedAt                                             time.Time
}

var (
	errSubscriptionConflict = errors.New("push subscription belongs to a different account")
	errSubscriptionLimit    = errors.New("too many push subscriptions")
)

const subscriptionColumns = `user_id::text, installation_id::text, endpoint, p256dh, auth, locale, time_zone, created_at, updated_at`
const maxInstallations = 12

func scanSubscription(row pgx.Row) (s Subscription, err error) {
	err = row.Scan(&s.UserID, &s.InstallationID, &s.Endpoint, &s.P256DH, &s.Auth, &s.Locale, &s.TimeZone, &s.CreatedAt, &s.UpdatedAt)
	return
}

func saveSubscription(ctx context.Context, db *pgxpool.Pool, s Subscription) error {
	tx, err := db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	// Either the endpoint or the installation may already be registered.
	// Serialize these infrequent writes across API instances so that
	// ownership checks, reassignment, and the per-user cap are atomic.
	if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(1094926928, 2011752519)"); err != nil {
		return err
	}
	var installationOwned bool
	if err := tx.QueryRow(ctx, `
		SELECT user_id = $1 FROM push_subscriptions WHERE installation_id = $2
	`, s.UserID, s.InstallationID).Scan(&installationOwned); err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return err
	} else if err == nil && !installationOwned {
		return errSubscriptionConflict
	}

	var sameKeys bool
	if err := tx.QueryRow(ctx, `
		SELECT p256dh = $2 AND auth = $3 FROM push_subscriptions WHERE endpoint = $1 AND installation_id <> $4 FOR UPDATE
	`, s.Endpoint, s.P256DH, s.Auth, s.InstallationID).Scan(&sameKeys); err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return err
	} else if err == nil {
		if !sameKeys {
			return errSubscriptionConflict
		}
		if _, err := tx.Exec(ctx, `DELETE FROM push_subscriptions WHERE endpoint = $1 AND installation_id <> $2`, s.Endpoint, s.InstallationID); err != nil {
			return err
		}
	}
	if !installationOwned {
		var count int
		if err := tx.QueryRow(ctx, `SELECT count(*) FROM push_subscriptions WHERE user_id = $1`, s.UserID).Scan(&count); err != nil {
			return err
		}
		if count >= maxInstallations {
			return errSubscriptionLimit
		}
	}

	_, err = tx.Exec(ctx, `
		INSERT INTO push_subscriptions (user_id, installation_id, endpoint, p256dh, auth, locale, time_zone)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		ON CONFLICT (installation_id) DO UPDATE SET
		    endpoint = excluded.endpoint, p256dh = excluded.p256dh, auth = excluded.auth,
		    locale = excluded.locale, time_zone = excluded.time_zone, updated_at = clock_timestamp()
		WHERE (push_subscriptions.endpoint, push_subscriptions.p256dh, push_subscriptions.auth,
		       push_subscriptions.locale, push_subscriptions.time_zone)
		      IS DISTINCT FROM (excluded.endpoint, excluded.p256dh, excluded.auth, excluded.locale, excluded.time_zone)
	`, s.UserID, s.InstallationID, s.Endpoint, s.P256DH, s.Auth, s.Locale, s.TimeZone)
	if err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func subscriptionActive(ctx context.Context, db *pgxpool.Pool, userID, installationID string) (bool, error) {
	var active bool
	err := db.QueryRow(ctx, `
		SELECT EXISTS (SELECT 1 FROM push_subscriptions WHERE user_id = $1 AND installation_id = $2)
	`, userID, installationID).Scan(&active)
	return active, err
}

func deleteSubscription(ctx context.Context, db *pgxpool.Pool, userID, installationID string) error {
	_, err := db.Exec(ctx, `DELETE FROM push_subscriptions WHERE user_id = $1 AND installation_id = $2`, userID, installationID)
	return err
}

// RemoveExpired only removes the version a provider reported as expired.
func RemoveExpired(ctx context.Context, db *pgxpool.Pool, s Subscription) error {
	_, err := db.Exec(ctx, `
		DELETE FROM push_subscriptions WHERE user_id = $1 AND installation_id = $2
		AND endpoint = $3 AND updated_at = $4
	`, s.UserID, s.InstallationID, s.Endpoint, s.UpdatedAt)
	return err
}

func claimTest(ctx context.Context, db *pgxpool.Pool, userID, installationID string) (Subscription, error) {
	return scanSubscription(db.QueryRow(ctx, `
		UPDATE push_subscriptions SET last_test_at = clock_timestamp()
		WHERE user_id = $1 AND installation_id = $2
		AND (last_test_at IS NULL OR last_test_at < clock_timestamp() - interval '30 seconds')
		RETURNING `+subscriptionColumns, userID, installationID))
}
