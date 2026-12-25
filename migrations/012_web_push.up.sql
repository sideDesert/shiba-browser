CREATE TABLE push_subscriptions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    endpoint text NOT NULL UNIQUE,
    p256dh text NOT NULL,
    auth text NOT NULL
);
CREATE INDEX push_user ON push_subscriptions(user_id);

CREATE TABLE push_outbox (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    subscription_id uuid NOT NULL REFERENCES push_subscriptions(id) ON DELETE CASCADE,
    kind text NOT NULL,
    item_id uuid NOT NULL,
    due timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    attempts int NOT NULL DEFAULT 0
);
CREATE INDEX push_due ON push_outbox(due);

CREATE FUNCTION queue_web_push() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_TABLE_NAME = 'chat_messages' THEN
        INSERT INTO push_outbox(subscription_id, kind, item_id)
        SELECT s.id, 'group', NEW.id FROM chatroom_members m
        JOIN push_subscriptions s ON s.user_id = m.user_id
        WHERE m.chatroom_id = NEW.chatroom_id AND NOT m.is_banned
          AND m.user_id <> NEW.user_id AND NOT NEW.is_deleted;
    ELSIF TG_TABLE_NAME = 'direct_messages' THEN
        INSERT INTO push_outbox(subscription_id, kind, item_id)
        SELECT id, 'direct', NEW.id FROM push_subscriptions WHERE user_id = NEW.recipient_id;
    ELSE
        INSERT INTO push_outbox(subscription_id, kind, item_id)
        SELECT id, 'request', NEW.id FROM push_subscriptions
        WHERE user_id = NEW.to_user_id AND NEW.status = 'pending';
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER push_group AFTER INSERT ON chat_messages FOR EACH ROW EXECUTE FUNCTION queue_web_push();
CREATE TRIGGER push_direct AFTER INSERT ON direct_messages FOR EACH ROW EXECUTE FUNCTION queue_web_push();
CREATE TRIGGER push_request AFTER INSERT ON friend_requests FOR EACH ROW EXECUTE FUNCTION queue_web_push();
