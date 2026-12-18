-- Retain screening history when the user who started it deletes their account.
ALTER TABLE calls
    ALTER COLUMN started_by DROP NOT NULL,
    DROP CONSTRAINT calls_started_by_fkey,
    ADD CONSTRAINT calls_started_by_fkey FOREIGN KEY (started_by) REFERENCES users(id) ON DELETE SET NULL;
