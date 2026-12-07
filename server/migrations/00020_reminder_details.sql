-- +goose Up
ALTER TABLE reminders
    ADD COLUMN estimated_cost_minor_units bigint CHECK (estimated_cost_minor_units >= 0),
    ADD COLUMN currency text,
    ADD COLUMN notes text;

-- +goose Down
ALTER TABLE reminders
    DROP COLUMN notes,
    DROP COLUMN currency,
    DROP COLUMN estimated_cost_minor_units;
