ALTER TABLE users ADD COLUMN IF NOT EXISTS friend_number integer
    GENERATED ALWAYS AS IDENTITY (START WITH 100001);
CREATE UNIQUE INDEX IF NOT EXISTS users_friend_number_idx ON users (friend_number);
