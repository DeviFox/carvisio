-- +goose Up
ALTER TABLE family_vehicle_invites ADD COLUMN pending_token text;

-- +goose Down
ALTER TABLE family_vehicle_invites DROP COLUMN pending_token;
