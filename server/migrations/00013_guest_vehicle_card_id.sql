-- +goose Up
ALTER TABLE guest_vehicle_submissions
    ADD COLUMN vehicle_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE;

-- +goose Down
ALTER TABLE guest_vehicle_submissions DROP COLUMN vehicle_id;
