CREATE TABLE notification_dismissals (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('direct', 'group', 'request')),
    item_id UUID NOT NULL,
    batch_id UUID NOT NULL,
    PRIMARY KEY (user_id, kind, item_id)
);

CREATE INDEX notification_dismissals_batch ON notification_dismissals (user_id, batch_id);
