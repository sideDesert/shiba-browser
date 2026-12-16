package repository

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"shiba/internal/models"
	"shiba/internal/testutil"
)

// createTestChatroom creates a chatroom for repository tests (avoids import cycle)
func createTestChatroom(t *testing.T, pool *pgxpool.Pool, masterID uuid.UUID, name string) *models.Chatroom {
	t.Helper()

	chatroomRepo := NewChatroomRepository(pool)
	chatroom := &models.Chatroom{
		Name:     name,
		MasterID: masterID,
	}

	err := chatroomRepo.Create(context.Background(), chatroom, masterID)
	if err != nil {
		t.Fatalf("failed to create test chatroom: %v", err)
	}

	return chatroom
}

func TestMessageRepository_Create(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	user := testutil.CreateTestUser(t, pool, "alice")
	chatroom := createTestChatroom(t, pool, user.ID, "Test Room")

	repo := NewMessageRepository(pool)

	message := &models.Message{
		ChatroomID: chatroom.ID,
		UserID:     user.ID,
		Content:    "Hello, world!",
	}

	err := repo.Create(context.Background(), message)
	if err != nil {
		t.Fatalf("Create failed: %v", err)
	}

	if message.ID == uuid.Nil {
		t.Error("expected message ID to be set")
	}
	if message.IsEdited {
		t.Error("expected IsEdited to be false")
	}
	if message.IsDeleted {
		t.Error("expected IsDeleted to be false")
	}
	if message.CreatedAt.IsZero() {
		t.Error("expected CreatedAt to be set")
	}
}

func TestMessageRepository_GetByID(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	user := testutil.CreateTestUser(t, pool, "alice")
	chatroom := createTestChatroom(t, pool, user.ID, "Test Room")

	repo := NewMessageRepository(pool)

	// Create a message
	message := &models.Message{
		ChatroomID: chatroom.ID,
		UserID:     user.ID,
		Content:    "Test message",
	}
	err := repo.Create(context.Background(), message)
	if err != nil {
		t.Fatalf("Create failed: %v", err)
	}

	// Get by ID
	retrieved, err := repo.GetByID(context.Background(), message.ID)
	if err != nil {
		t.Fatalf("GetByID failed: %v", err)
	}

	if retrieved.Content != "Test message" {
		t.Errorf("expected content 'Test message', got '%s'", retrieved.Content)
	}

	// Test not found
	_, err = repo.GetByID(context.Background(), uuid.New())
	if err != ErrMessageNotFound {
		t.Errorf("expected ErrMessageNotFound, got %v", err)
	}
}

func TestMessageRepository_GetByIDWithUser(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	user := testutil.CreateTestUser(t, pool, "alice")
	chatroom := createTestChatroom(t, pool, user.ID, "Test Room")

	repo := NewMessageRepository(pool)

	message := &models.Message{
		ChatroomID: chatroom.ID,
		UserID:     user.ID,
		Content:    "Test message",
	}
	err := repo.Create(context.Background(), message)
	if err != nil {
		t.Fatalf("Create failed: %v", err)
	}

	retrieved, err := repo.GetByIDWithUser(context.Background(), message.ID)
	if err != nil {
		t.Fatalf("GetByIDWithUser failed: %v", err)
	}

	if retrieved.User == nil {
		t.Fatal("expected User to be populated")
	}
	if retrieved.User.DisplayName != "alice" {
		t.Errorf("expected user display name 'alice', got '%s'", retrieved.User.DisplayName)
	}
}

func TestMessageRepository_GetMessages(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	user := testutil.CreateTestUser(t, pool, "alice")
	chatroom := createTestChatroom(t, pool, user.ID, "Test Room")

	repo := NewMessageRepository(pool)

	// Create multiple messages
	for i := 0; i < 5; i++ {
		message := &models.Message{
			ChatroomID: chatroom.ID,
			UserID:     user.ID,
			Content:    "Message " + string(rune('A'+i)),
		}
		err := repo.Create(context.Background(), message)
		if err != nil {
			t.Fatalf("Create failed: %v", err)
		}
		time.Sleep(10 * time.Millisecond) // Ensure different timestamps
	}

	// Get all messages
	messages, err := repo.GetMessages(context.Background(), chatroom.ID, 10, nil)
	if err != nil {
		t.Fatalf("GetMessages failed: %v", err)
	}

	if len(messages) != 5 {
		t.Errorf("expected 5 messages, got %d", len(messages))
	}

	// Messages should be in reverse chronological order
	if messages[0].Content != "Message E" {
		t.Errorf("expected first message to be 'Message E', got '%s'", messages[0].Content)
	}

	// Test pagination with limit
	messages, err = repo.GetMessages(context.Background(), chatroom.ID, 2, nil)
	if err != nil {
		t.Fatalf("GetMessages with limit failed: %v", err)
	}

	// Should return 3 (limit+1 to check for more)
	if len(messages) != 3 {
		t.Errorf("expected 3 messages (limit+1), got %d", len(messages))
	}

	// Test with before cursor
	cursor := messages[1].CreatedAt
	messages, err = repo.GetMessages(context.Background(), chatroom.ID, 10, &cursor)
	if err != nil {
		t.Fatalf("GetMessages with cursor failed: %v", err)
	}

	// Should get messages before the cursor
	for _, m := range messages {
		if !m.CreatedAt.Before(cursor) {
			t.Errorf("message created_at %v should be before cursor %v", m.CreatedAt, cursor)
		}
	}
}

func TestMessageRepository_Update(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	user := testutil.CreateTestUser(t, pool, "alice")
	chatroom := createTestChatroom(t, pool, user.ID, "Test Room")

	repo := NewMessageRepository(pool)

	message := &models.Message{
		ChatroomID: chatroom.ID,
		UserID:     user.ID,
		Content:    "Original content",
	}
	err := repo.Create(context.Background(), message)
	if err != nil {
		t.Fatalf("Create failed: %v", err)
	}

	// Update the message
	updated, err := repo.Update(context.Background(), message.ID, "Updated content")
	if err != nil {
		t.Fatalf("Update failed: %v", err)
	}

	if updated.Content != "Updated content" {
		t.Errorf("expected content 'Updated content', got '%s'", updated.Content)
	}
	if !updated.IsEdited {
		t.Error("expected IsEdited to be true")
	}

	// Test update non-existent message
	_, err = repo.Update(context.Background(), uuid.New(), "content")
	if err != ErrMessageNotFound {
		t.Errorf("expected ErrMessageNotFound, got %v", err)
	}
}

func TestMessageRepository_SoftDelete(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	user := testutil.CreateTestUser(t, pool, "alice")
	chatroom := createTestChatroom(t, pool, user.ID, "Test Room")

	repo := NewMessageRepository(pool)

	message := &models.Message{
		ChatroomID: chatroom.ID,
		UserID:     user.ID,
		Content:    "To be deleted",
	}
	err := repo.Create(context.Background(), message)
	if err != nil {
		t.Fatalf("Create failed: %v", err)
	}

	// Soft delete
	err = repo.SoftDelete(context.Background(), message.ID)
	if err != nil {
		t.Fatalf("SoftDelete failed: %v", err)
	}

	// Verify it's soft deleted
	retrieved, err := repo.GetByID(context.Background(), message.ID)
	if err != nil {
		t.Fatalf("GetByID failed: %v", err)
	}

	if !retrieved.IsDeleted {
		t.Error("expected IsDeleted to be true")
	}
	if retrieved.Content != "[deleted]" {
		t.Errorf("expected content '[deleted]', got '%s'", retrieved.Content)
	}

	// Cannot update deleted message
	_, err = repo.Update(context.Background(), message.ID, "new content")
	if err != ErrMessageNotFound {
		t.Errorf("expected ErrMessageNotFound for deleted message, got %v", err)
	}

	// Test delete non-existent message
	err = repo.SoftDelete(context.Background(), uuid.New())
	if err != ErrMessageNotFound {
		t.Errorf("expected ErrMessageNotFound, got %v", err)
	}
}

func TestMessageRepository_ReadReceipts(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	alice := testutil.CreateTestUser(t, pool, "alice")
	bob := testutil.CreateTestUser(t, pool, "bob")
	chatroom := createTestChatroom(t, pool, alice.ID, "Test Room")

	// Add bob as member
	chatroomRepo := NewChatroomRepository(pool)
	chatroomRepo.AddMember(context.Background(), chatroom.ID, bob.ID, models.RoleMember)

	repo := NewMessageRepository(pool)

	// Alice sends a message
	message := &models.Message{
		ChatroomID: chatroom.ID,
		UserID:     alice.ID,
		Content:    "Hello Bob!",
	}
	err := repo.Create(context.Background(), message)
	if err != nil {
		t.Fatalf("Create failed: %v", err)
	}

	// Bob marks it as read
	err = repo.MarkAsRead(context.Background(), message.ID, bob.ID)
	if err != nil {
		t.Fatalf("MarkAsRead failed: %v", err)
	}

	// Get read receipts
	receipts, err := repo.GetReadReceipts(context.Background(), message.ID)
	if err != nil {
		t.Fatalf("GetReadReceipts failed: %v", err)
	}

	if len(receipts) != 1 {
		t.Fatalf("expected 1 receipt, got %d", len(receipts))
	}
	if receipts[0].UserID != bob.ID {
		t.Errorf("expected user ID %s, got %s", bob.ID, receipts[0].UserID)
	}
	if receipts[0].User.DisplayName != "bob" {
		t.Errorf("expected user display name 'bob', got '%s'", receipts[0].User.DisplayName)
	}

	// Mark as read again (should be idempotent)
	err = repo.MarkAsRead(context.Background(), message.ID, bob.ID)
	if err != nil {
		t.Fatalf("MarkAsRead idempotent failed: %v", err)
	}

	receipts, err = repo.GetReadReceipts(context.Background(), message.ID)
	if err != nil {
		t.Fatalf("GetReadReceipts failed: %v", err)
	}
	if len(receipts) != 1 {
		t.Errorf("expected still 1 receipt after duplicate, got %d", len(receipts))
	}
}

func TestMessageRepository_MarkMultipleAsRead(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	alice := testutil.CreateTestUser(t, pool, "alice")
	bob := testutil.CreateTestUser(t, pool, "bob")
	chatroom := createTestChatroom(t, pool, alice.ID, "Test Room")

	chatroomRepo := NewChatroomRepository(pool)
	chatroomRepo.AddMember(context.Background(), chatroom.ID, bob.ID, models.RoleMember)

	repo := NewMessageRepository(pool)

	// Alice sends multiple messages
	var messageIDs []uuid.UUID
	for i := 0; i < 3; i++ {
		message := &models.Message{
			ChatroomID: chatroom.ID,
			UserID:     alice.ID,
			Content:    "Message",
		}
		err := repo.Create(context.Background(), message)
		if err != nil {
			t.Fatalf("Create failed: %v", err)
		}
		messageIDs = append(messageIDs, message.ID)
	}

	// Bob marks all as read at once
	err := repo.MarkMultipleAsRead(context.Background(), messageIDs, bob.ID)
	if err != nil {
		t.Fatalf("MarkMultipleAsRead failed: %v", err)
	}

	// Verify all are marked as read
	for _, msgID := range messageIDs {
		receipts, err := repo.GetReadReceipts(context.Background(), msgID)
		if err != nil {
			t.Fatalf("GetReadReceipts failed: %v", err)
		}
		if len(receipts) != 1 {
			t.Errorf("expected 1 receipt for message %s, got %d", msgID, len(receipts))
		}
	}
}

func TestMessageRepository_GetUnreadCount(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	alice := testutil.CreateTestUser(t, pool, "alice")
	bob := testutil.CreateTestUser(t, pool, "bob")
	chatroom := createTestChatroom(t, pool, alice.ID, "Test Room")

	chatroomRepo := NewChatroomRepository(pool)
	chatroomRepo.AddMember(context.Background(), chatroom.ID, bob.ID, models.RoleMember)

	repo := NewMessageRepository(pool)

	// Alice sends 3 messages
	for i := 0; i < 3; i++ {
		message := &models.Message{
			ChatroomID: chatroom.ID,
			UserID:     alice.ID,
			Content:    "Message",
		}
		err := repo.Create(context.Background(), message)
		if err != nil {
			t.Fatalf("Create failed: %v", err)
		}
	}

	// Bob has 3 unread messages
	count, err := repo.GetUnreadCount(context.Background(), chatroom.ID, bob.ID)
	if err != nil {
		t.Fatalf("GetUnreadCount failed: %v", err)
	}
	if count != 3 {
		t.Errorf("expected 3 unread, got %d", count)
	}

	// Alice has 0 unread (her own messages)
	count, err = repo.GetUnreadCount(context.Background(), chatroom.ID, alice.ID)
	if err != nil {
		t.Fatalf("GetUnreadCount failed: %v", err)
	}
	if count != 0 {
		t.Errorf("expected 0 unread for sender, got %d", count)
	}

	// Bob reads 2 messages
	messages, _ := repo.GetMessages(context.Background(), chatroom.ID, 10, nil)
	err = repo.MarkAsRead(context.Background(), messages[0].ID, bob.ID)
	if err != nil {
		t.Fatalf("MarkAsRead failed: %v", err)
	}
	err = repo.MarkAsRead(context.Background(), messages[1].ID, bob.ID)
	if err != nil {
		t.Fatalf("MarkAsRead failed: %v", err)
	}

	// Bob now has 1 unread
	count, err = repo.GetUnreadCount(context.Background(), chatroom.ID, bob.ID)
	if err != nil {
		t.Fatalf("GetUnreadCount failed: %v", err)
	}
	if count != 1 {
		t.Errorf("expected 1 unread, got %d", count)
	}
}

func TestReplyAndMentionScope(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)
	ctx := context.Background()
	alice := testutil.CreateTestUser(t, pool, "Alice")
	other := testutil.CreateTestUser(t, pool, "Other")
	room := createTestChatroom(t, pool, alice.ID, "Film")
	second := createTestChatroom(t, pool, alice.ID, "Games")
	repo := NewMessageRepository(pool)
	parent := &models.Message{ChatroomID: room.ID, UserID: alice.ID, Content: "Friday?"}
	if err := repo.Create(ctx, parent); err != nil {
		t.Fatal(err)
	}
	reply := &models.Message{ChatroomID: second.ID, UserID: alice.ID, Content: "🍿 @Alice", ReplyToID: &parent.ID}
	if err := repo.Create(ctx, reply); err != ErrMessageContext {
		t.Fatalf("cross-room reply: %v", err)
	}
	reply.ChatroomID = room.ID
	reply.Mentions = []models.Mention{{UserID: other.ID, Name: "Alice", Start: 3}}
	if err := repo.Create(ctx, reply); err != ErrMessageContext {
		t.Fatalf("invalid mention: %v", err)
	}
	reply.Mentions[0].UserID = alice.ID
	if err := repo.Create(ctx, reply); err != nil {
		t.Fatal(err)
	}
	got, err := repo.GetByIDWithUser(ctx, reply.ID)
	if err != nil || got.Reply == nil || got.Reply.Content != "Friday?" || len(got.Mentions) != 1 || got.Mentions[0] != reply.Mentions[0] {
		t.Fatalf("reply: %+v, %v", got, err)
	}
	if err := repo.SoftDelete(ctx, parent.ID); err != nil {
		t.Fatal(err)
	}
	history, err := repo.GetMessages(ctx, room.ID, 10, nil)
	if err != nil || len(history) == 0 || history[0].Reply == nil || !history[0].Reply.Deleted || history[0].Reply.Content != "" {
		t.Fatalf("deleted quote: %v %v", history, err)
	}
}
