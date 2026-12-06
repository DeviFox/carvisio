-- +goose Up
CREATE TABLE push_subscriptions (
    installation_id uuid PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    endpoint text NOT NULL UNIQUE,
    p256dh text NOT NULL,
    auth text NOT NULL,
    locale text NOT NULL CHECK (locale IN ('ru', 'en')),
    time_zone text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    last_test_at timestamptz
);
CREATE INDEX push_subscriptions_user_idx ON push_subscriptions (user_id);

CREATE TABLE push_preferences (
    user_id uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    replacement boolean NOT NULL,
    plans boolean NOT NULL,
    mileage boolean NOT NULL,
    mileage_days integer NOT NULL CHECK (mileage_days IN (7, 14, 30)),
    family boolean NOT NULL
);

-- +goose Down
DROP TABLE push_preferences;
DROP TABLE push_subscriptions;
