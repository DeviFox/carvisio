-- +goose Up
ALTER TABLE users
    ADD COLUMN google_subject text UNIQUE,
    ALTER COLUMN password_hash DROP NOT NULL,
    ADD CONSTRAINT users_sign_in_method CHECK (password_hash IS NOT NULL OR google_subject IS NOT NULL);

-- +goose Down
-- Refuse rollback while any account still depends on Google to sign in.
ALTER TABLE users
    ALTER COLUMN password_hash SET NOT NULL,
    DROP CONSTRAINT users_sign_in_method,
    DROP COLUMN google_subject;
