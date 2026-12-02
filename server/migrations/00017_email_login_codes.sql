-- +goose Up
CREATE TABLE email_login_codes (
    challenge_hash bytea       PRIMARY KEY,
    user_id        uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    code_digest    bytea       NOT NULL,
    attempts       smallint    NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    expires_at     timestamptz NOT NULL
);

CREATE INDEX email_login_codes_user_id_idx ON email_login_codes (user_id);
CREATE INDEX email_login_codes_expires_at_idx ON email_login_codes (expires_at);

-- +goose Down
DROP TABLE email_login_codes;
