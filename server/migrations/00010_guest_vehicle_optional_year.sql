-- +goose Up
ALTER TABLE guest_vehicle_submissions ALTER COLUMN year DROP NOT NULL;

-- +goose Down
ALTER TABLE guest_vehicle_submissions ALTER COLUMN year SET NOT NULL;
