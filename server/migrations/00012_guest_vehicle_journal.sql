-- +goose Up
ALTER TABLE guest_vehicle_submissions
    ADD COLUMN garage jsonb,
    ADD COLUMN garage_revision bigint NOT NULL DEFAULT 0;

-- +goose Down
ALTER TABLE guest_vehicle_submissions
    DROP COLUMN garage,
    DROP COLUMN garage_revision;
