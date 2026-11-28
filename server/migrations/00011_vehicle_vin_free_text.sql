-- +goose Up
ALTER TABLE vehicles DROP CONSTRAINT vehicles_vin_check;

-- +goose Down
ALTER TABLE vehicles ADD CONSTRAINT vehicles_vin_check CHECK (vin ~ '^[A-Z0-9-]{5,20}$');
