-- +goose Up
CREATE TABLE family_entitlements (
    user_id uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    can_invite boolean NOT NULL DEFAULT false,
    access_until timestamptz
);

CREATE TABLE family_vehicle_access (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id uuid NOT NULL,
    vehicle_id uuid NOT NULL,
    member_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    UNIQUE (owner_id, vehicle_id, member_id),
    FOREIGN KEY (owner_id, vehicle_id) REFERENCES vehicles (user_id, id) ON DELETE CASCADE,
    CHECK (owner_id <> member_id)
);
CREATE INDEX family_vehicle_access_member_idx ON family_vehicle_access (member_id);

CREATE TABLE family_vehicle_invites (
    token_hash bytea PRIMARY KEY,
    owner_id uuid NOT NULL,
    vehicle_id uuid NOT NULL,
    expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days',
    access_id uuid REFERENCES family_vehicle_access (id) ON DELETE CASCADE,
    FOREIGN KEY (owner_id, vehicle_id) REFERENCES vehicles (user_id, id) ON DELETE CASCADE
);
CREATE INDEX family_vehicle_invites_vehicle_idx ON family_vehicle_invites (owner_id, vehicle_id);

-- +goose Down
DROP TABLE family_vehicle_invites;
DROP TABLE family_vehicle_access;
DROP TABLE family_entitlements;
