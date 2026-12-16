ALTER TABLE chat_messages
    ADD COLUMN reply_to_id UUID REFERENCES chat_messages(id) ON DELETE SET NULL,
    ADD COLUMN mentions JSONB;
ALTER TABLE direct_messages
    ADD COLUMN reply_to_id UUID REFERENCES direct_messages(id) ON DELETE SET NULL;
CREATE INDEX chat_messages_reply_idx ON chat_messages(reply_to_id) WHERE reply_to_id IS NOT NULL;
CREATE INDEX direct_messages_reply_idx ON direct_messages(reply_to_id) WHERE reply_to_id IS NOT NULL;
