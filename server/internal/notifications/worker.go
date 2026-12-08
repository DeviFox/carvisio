package notifications

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"
	_ "time/tzdata"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	subscriptionPageSize = 100
	dispatchInterval     = time.Minute
)

type Worker struct {
	db   *pgxpool.Pool
	send func(context.Context, Subscription, Payload, time.Duration) error
	log  *slog.Logger
}

func NewWorker(db *pgxpool.Pool, send func(context.Context, Subscription, Payload, time.Duration) error, logger *slog.Logger) *Worker {
	return &Worker{db: db, send: send, log: logger}
}

func (w *Worker) Run(ctx context.Context) {
	ticker := time.NewTicker(dispatchInterval)
	defer ticker.Stop()
	for ctx.Err() == nil {
		passCtx, cancel := context.WithTimeout(ctx, dispatchInterval-5*time.Second)
		err := w.dispatch(passCtx, time.Now())
		cancel()
		if err != nil && ctx.Err() == nil {
			w.log.Warn("web push dispatch pass", "error", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

type dueNotification struct {
	kind, entityKey, vehicleKey, vehicleID, vehicleName, accessID, targetID, label string
	daysLeft, kmLeft, mileageAgeDays                                               *int
	overdue                                                                        bool
}

func (w *Worker) dispatch(ctx context.Context, now time.Time) error {
	var after *string
	for {
		page, err := w.subscriptions(ctx, after)
		if err != nil {
			return fmt.Errorf("list push subscriptions: %w", err)
		}
		for _, sub := range page {
			zone, err := time.LoadLocation(sub.TimeZone)
			if err != nil {
				w.log.Warn("web push time zone unavailable", "installation", sub.InstallationID)
				continue
			}
			local := now.In(zone)
			if local.Hour() < 10 || local.Hour() >= 20 {
				continue
			}
			if err := w.dispatchSubscription(ctx, sub, now, pgtype.Date{Time: local, Valid: true}); err != nil {
				if ctx.Err() != nil {
					return ctx.Err()
				}
				w.log.Warn("web push subscription dispatch", "installation", sub.InstallationID, "error", err)
			}
		}
		if len(page) < subscriptionPageSize {
			return nil
		}
		after = &page[len(page)-1].InstallationID
	}
}

func (w *Worker) subscriptions(ctx context.Context, after *string) ([]Subscription, error) {
	rows, err := w.db.Query(ctx, `SELECT `+subscriptionColumns+`
		FROM push_subscriptions WHERE ($1::uuid IS NULL OR installation_id > $1)
		ORDER BY installation_id LIMIT $2
	`, after, subscriptionPageSize)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (Subscription, error) { return scanSubscription(row) })
}

func (w *Worker) findDue(ctx context.Context, sub Subscription, now time.Time, day pgtype.Date, vehicleKey string, leaseID *string) ([]dueNotification, error) {
	rows, err := w.db.Query(ctx, dueNotificationsSQL, sub.UserID, day, now, vehicleKey, leaseID, sub.InstallationID, sub.UpdatedAt)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (dueNotification, error) {
		var item dueNotification
		err := row.Scan(&item.kind, &item.entityKey, &item.vehicleKey, &item.vehicleID, &item.vehicleName,
			&item.accessID, &item.targetID, &item.label, &item.daysLeft, &item.kmLeft, &item.overdue, &item.mileageAgeDays)
		return item, err
	})
}

func (w *Worker) dispatchSubscription(ctx context.Context, sub Subscription, now time.Time, day pgtype.Date) error {
	due, err := w.findDue(ctx, sub, now, day, "", nil)
	if err != nil {
		return fmt.Errorf("find due notifications: %w", err)
	}
	var groups [][]dueNotification
	groupIndex := make(map[string]int)
	for _, item := range due {
		index, exists := groupIndex[item.vehicleKey]
		if !exists {
			index = len(groups)
			groupIndex[item.vehicleKey] = index
			groups = append(groups, nil)
		}
		groups[index] = append(groups[index], item)
	}
	for _, group := range groups {
		lease, err := w.claim(ctx, sub, group)
		if err != nil {
			return fmt.Errorf("claim notification group: %w", err)
		}
		if lease.id != "" {
			if err := w.deliver(ctx, sub, lease, now, day); err != nil {
				return err
			}
		}
	}
	return nil
}

type deliveryLease struct {
	id, vehicleKey  string
	attempts, count int
}

func (w *Worker) claim(ctx context.Context, sub Subscription, group []dueNotification) (deliveryLease, error) {
	tx, err := w.db.Begin(ctx)
	if err != nil {
		return deliveryLease{}, err
	}
	defer tx.Rollback(ctx)

	// The transaction selects one batch for a car across API instances. Its
	// lease remains in Postgres after commit, through the HTTP request.
	lease := deliveryLease{vehicleKey: group[0].vehicleKey}
	var locked bool
	if err := tx.QueryRow(ctx, "SELECT pg_try_advisory_xact_lock(hashtextextended($1, 0))",
		"carvisio-push/"+sub.InstallationID+"/"+lease.vehicleKey).Scan(&locked); err != nil || !locked {
		return deliveryLease{}, err
	}
	kinds, keys := make([]string, len(group)), make([]string, len(group))
	for i, item := range group {
		kinds[i], keys[i] = item.kind, item.entityKey
	}
	rows, err := tx.Query(ctx, claimNotificationGroupSQL, sub.UserID, sub.InstallationID, lease.vehicleKey, kinds, keys, sub.UpdatedAt)
	if err != nil {
		return deliveryLease{}, err
	}
	var attempts int
	_, err = pgx.ForEachRow(rows, []any{&lease.id, &attempts}, func() error {
		lease.count++
		lease.attempts = max(lease.attempts, attempts)
		return nil
	})
	if err != nil {
		return deliveryLease{}, err
	}
	return lease, tx.Commit(ctx)
}

func (w *Worker) deliver(ctx context.Context, sub Subscription, lease deliveryLease, now time.Time, day pgtype.Date) error {
	current, err := w.findDue(ctx, sub, now, day, lease.vehicleKey, &lease.id)
	if err != nil || len(current) == 0 {
		return errors.Join(err, w.finishLease(ctx, sub, lease, false, true, 0))
	}
	if len(current) < lease.count {
		valid := make([]string, len(current))
		for i, item := range current {
			valid[i] = item.entityKey
		}
		if _, err := w.db.Exec(ctx, `
			UPDATE push_deliveries SET lease_id = gen_random_uuid(), lease_until = now(), attempts = attempts - 1
			WHERE user_id = $1 AND installation_id = $2 AND lease_id = $3 AND NOT (entity_key = ANY($4::text[]))
		`, sub.UserID, sub.InstallationID, lease.id, valid); err != nil {
			return errors.Join(err, w.finishLease(ctx, sub, lease, false, true, 0))
		}
	}

	sendCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	err = w.send(sendCtx, sub, groupPayload(current, sub), 4*time.Hour)
	cancel()
	if err == nil || errors.Is(err, ErrPushRejected) {
		if err != nil {
			w.log.Warn("web push notification rejected", "events", len(current))
		}
		return w.finishLease(ctx, sub, lease, true, false, 0)
	}
	if errors.Is(err, ErrSubscriptionGone) {
		revokeCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 3*time.Second)
		revokeErr := RemoveExpired(revokeCtx, w.db, sub)
		cancel()
		return errors.Join(revokeErr, w.finishLease(ctx, sub, lease, false, true, time.Minute))
	}

	w.log.Warn("web push notification temporarily failed", "events", len(current), "attempt", lease.attempts)
	return w.finishLease(ctx, sub, lease, false, false, retryDelay(lease.attempts, err))
}

func retryDelay(attempts int, err error) time.Duration {
	delays := [...]time.Duration{time.Minute, 5 * time.Minute, 20 * time.Minute, time.Hour}
	delay := delays[min(max(attempts-1, 0), len(delays)-1)]
	var provider *PushRetryError
	if errors.As(err, &provider) {
		delay = max(delay, min(provider.RetryAfter, 24*time.Hour))
	}
	return delay
}

func (w *Worker) finishLease(ctx context.Context, sub Subscription, lease deliveryLease, finished, abandoned bool, retry time.Duration) error {
	// Let the bounded journal write complete after a timed-out provider call.
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 3*time.Second)
	defer cancel()
	_, err := w.db.Exec(ctx, `
		UPDATE push_deliveries
		SET finished_at = CASE WHEN $4 OR (attempts >= 5 AND NOT $5) THEN now() END,
		    attempts = CASE WHEN $5 THEN attempts - 1 ELSE attempts END,
		    next_attempt_at = now() + ($6::int * interval '1 second'),
		    lease_until = now()
		WHERE user_id = $1 AND installation_id = $2 AND lease_id = $3
	`, sub.UserID, sub.InstallationID, lease.id, finished, abandoned, int(retry/time.Second))
	if err != nil {
		return fmt.Errorf("record notification result: %w", err)
	}
	return nil
}
