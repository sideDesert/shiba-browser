package testutil

import (
	"context"
	"fmt"
	"os"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"shiba/internal/models"
)

func GetTestDB(t *testing.T) *pgxpool.Pool {
	t.Helper()

	dbURL := os.Getenv("TEST_DATABASE_URL")
	if dbURL == "" {
		dbURL = "postgres://postgres:postgres@localhost:5432/shiba_test?sslmode=disable"
	}

	pool, err := pgxpool.New(context.Background(), dbURL)
	if err != nil {
		t.Fatalf("failed to connect to test database: %v", err)
	}

	// Ensure schema is up to date (add missing columns)
	ensureSchema(t, pool)

	return pool
}

// ensureSchema ensures the test database has all required columns
func ensureSchema(t *testing.T, pool *pgxpool.Pool) {
	t.Helper()

	// Add started_by column to browser_containers if missing
	_, err := pool.Exec(context.Background(), `
		DO $$
		BEGIN
			IF NOT EXISTS (
				SELECT 1 FROM information_schema.columns
				WHERE table_name = 'browser_containers' AND column_name = 'started_by'
			) THEN
				ALTER TABLE browser_containers ADD COLUMN started_by UUID REFERENCES users(id);
			END IF;
		END $$;
	`)
	if err != nil {
		t.Logf("warning: failed to ensure schema: %v", err)
	}
}

func CleanupDB(t *testing.T, pool *pgxpool.Pool) {
	t.Helper()

	tables := []string{
		"browser_containers",
		"call_participants",
		"calls",
		"message_read_receipts",
		"chat_messages",
		"chatroom_members",
		"chatrooms",
		"friendships",
		"friend_requests",
		"users",
	}

	for _, table := range tables {
		_, err := pool.Exec(context.Background(), fmt.Sprintf("DELETE FROM %s", table))
		if err != nil {
			t.Fatalf("failed to clean table %s: %v", table, err)
		}
	}
}

// CreateTestUser creates a test user directly via SQL to avoid import cycle
func CreateTestUser(t *testing.T, pool *pgxpool.Pool, name string) *models.User {
	t.Helper()

	user := &models.User{
		GoogleID:    "google-" + uuid.New().String()[:8],
		Email:       name + "@test.com",
		DisplayName: name,
	}

	err := pool.QueryRow(context.Background(), `
		INSERT INTO users (google_id, email, display_name)
		VALUES ($1, $2, $3)
		RETURNING id, avatar_url, created_at, updated_at
	`, user.GoogleID, user.Email, user.DisplayName).Scan(
		&user.ID, &user.AvatarURL, &user.CreatedAt, &user.UpdatedAt,
	)
	if err != nil {
		t.Fatalf("failed to create test user: %v", err)
	}

	return user
}

// CreateTestChatroom creates a test chatroom directly via SQL to avoid import cycle
func CreateTestChatroom(t *testing.T, pool *pgxpool.Pool, masterID uuid.UUID, name string) *models.Chatroom {
	t.Helper()

	chatroom := &models.Chatroom{
		Name:     name,
		MasterID: masterID,
	}

	// Generate invite code
	inviteCode := uuid.New().String()[:8]

	err := pool.QueryRow(context.Background(), `
		INSERT INTO chatrooms (name, master_id, invite_code)
		VALUES ($1, $2, $3)
		RETURNING id, description, icon_url, invite_code, created_at, updated_at
	`, name, masterID, inviteCode).Scan(
		&chatroom.ID, &chatroom.Description, &chatroom.IconURL,
		&chatroom.InviteCode, &chatroom.CreatedAt, &chatroom.UpdatedAt,
	)
	if err != nil {
		t.Fatalf("failed to create test chatroom: %v", err)
	}

	// Add master as member
	_, err = pool.Exec(context.Background(), `
		INSERT INTO chatroom_members (chatroom_id, user_id, role)
		VALUES ($1, $2, 'master')
	`, chatroom.ID, masterID)
	if err != nil {
		t.Fatalf("failed to add master as member: %v", err)
	}

	return chatroom
}
