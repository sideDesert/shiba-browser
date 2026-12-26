CREATE TABLE IF NOT EXISTS direct_guests (
    session_id uuid NOT NULL REFERENCES direct_sessions(id) ON DELETE CASCADE,
    call_id uuid NOT NULL REFERENCES calls(id) ON DELETE CASCADE,
    inviter uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    guest uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at timestamptz DEFAULT now() + interval '45 seconds',
    PRIMARY KEY (session_id, guest),
    CHECK (guest <> inviter)
);
CREATE INDEX IF NOT EXISTS direct_guests_user ON direct_guests(guest);
