-- The invitation becomes the room ID on acceptance. No room exists while ringing.
CREATE TABLE direct_sessions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    caller uuid NOT NULL REFERENCES users ON DELETE CASCADE,
    recipient uuid REFERENCES users ON DELETE SET NULL,
    mode text NOT NULL CHECK (mode IN ('call', 'screening')),
    room_id uuid UNIQUE REFERENCES chatrooms ON DELETE CASCADE,
    next_check timestamptz,
    expires_at timestamptz DEFAULT now() + interval '45 seconds',
    CHECK (caller <> recipient),
    CHECK (room_id IS NULL OR room_id = id)
);
CREATE INDEX direct_sessions_caller ON direct_sessions(caller);
CREATE INDEX direct_sessions_recipient ON direct_sessions(recipient);
