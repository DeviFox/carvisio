-- +goose Up
-- Delivery history survives a subscription being turned off and on again.
CREATE TABLE push_deliveries (
    user_id         uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    installation_id uuid        NOT NULL,
    kind            text        NOT NULL CHECK (kind IN ('plan', 'replacement', 'mileage')),
    entity_key      text        NOT NULL,
    vehicle_key     text        NOT NULL,
    attempts        smallint    NOT NULL CHECK (attempts BETWEEN 0 AND 5),
    next_attempt_at timestamptz NOT NULL,
    lease_id        uuid        NOT NULL,
    lease_until     timestamptz NOT NULL,
    finished_at     timestamptz,
    PRIMARY KEY (user_id, installation_id, kind, entity_key)
);

CREATE INDEX push_deliveries_vehicle_lease_idx
    ON push_deliveries (user_id, installation_id, vehicle_key, lease_until);
CREATE INDEX push_plan_due_idx ON reminders (user_id, due_at_date)
    WHERE status = 'open' AND due_at_date IS NOT NULL;
CREATE INDEX push_actual_mileage_idx ON mileage_entries (user_id, vehicle_id, date DESC, id DESC)
    WHERE source IN ('owner', 'service');

-- +goose Down
DROP INDEX push_actual_mileage_idx;
DROP INDEX push_plan_due_idx;
DROP TABLE push_deliveries;
