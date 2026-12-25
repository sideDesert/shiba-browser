ALTER TABLE users ADD COLUMN lounge_icon text NOT NULL DEFAULT ''
    CHECK (lounge_icon IN ('', 'maya', 'theo', 'nina', 'star', 'flower', 'leaf'));

CREATE TABLE lounge_images (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
    room_id uuid REFERENCES chatrooms ON DELETE CASCADE,
    peer_id uuid REFERENCES users ON DELETE CASCADE,
    room_message uuid REFERENCES chat_messages ON DELETE CASCADE,
    direct_message uuid REFERENCES direct_messages ON DELETE CASCADE,
    uploaded_at timestamptz NOT NULL DEFAULT now(),
    webp bytea NOT NULL CHECK (octet_length(webp) BETWEEN 12 AND 524288),
    CHECK (num_nonnulls(room_id, peer_id) = 1),
    CHECK (room_message IS NULL OR room_id IS NOT NULL),
    CHECK (direct_message IS NULL OR peer_id IS NOT NULL)
);
CREATE INDEX lounge_pending ON lounge_images(uploaded_at)
    WHERE room_message IS NULL AND direct_message IS NULL;

-- Only the original sender can publish a draft, once, in its original conversation.
CREATE FUNCTION publish_lounge_images() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE ref text;
BEGIN
    FOR ref IN SELECT m[1] FROM regexp_matches(NEW.content, '\[image:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\]', 'g') AS m LOOP
        IF TG_TABLE_NAME = 'chat_messages' THEN
            UPDATE lounge_images SET room_message = NEW.id
            WHERE id = ref::uuid AND owner_id = NEW.user_id AND room_id = NEW.chatroom_id AND room_message IS NULL;
        ELSE
            UPDATE lounge_images SET direct_message = NEW.id
            WHERE id = ref::uuid AND owner_id = NEW.sender_id AND peer_id = NEW.recipient_id AND direct_message IS NULL;
        END IF;
    END LOOP;
    RETURN NEW;
END
$$;
CREATE TRIGGER publish_room_images AFTER INSERT ON chat_messages
    FOR EACH ROW WHEN (position('[image:' in NEW.content) > 0) EXECUTE FUNCTION publish_lounge_images();
CREATE TRIGGER publish_direct_images AFTER INSERT ON direct_messages
    FOR EACH ROW WHEN (position('[image:' in NEW.content) > 0) EXECUTE FUNCTION publish_lounge_images();
