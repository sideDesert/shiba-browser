-- Start existing conversations at rollout so old history does not become unread.
ALTER TABLE friendships
    ADD COLUMN read_through TIMESTAMPTZ NOT NULL DEFAULT now(),
    ADD COLUMN read_message_id UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000';
ALTER TABLE chatroom_members
    ADD COLUMN read_through TIMESTAMPTZ NOT NULL DEFAULT now(),
    ADD COLUMN read_message_id UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000';
