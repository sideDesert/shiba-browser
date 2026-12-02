package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"shiba/internal/middleware"
	"shiba/internal/models"
	"shiba/internal/repository"
	"shiba/internal/service"
	"shiba/internal/testutil"
)

func TestMessageHandler_SendMessage(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	user := testutil.CreateTestUser(t, pool, "alice")
	chatroom := testutil.CreateTestChatroom(t, pool, user.ID, "Test Room")

	messageRepo := repository.NewMessageRepository(pool)
	chatroomRepo := repository.NewChatroomRepository(pool)
	messageService := service.NewMessageService(messageRepo, chatroomRepo)
	handler := NewMessageHandler(messageService, nil)

	tests := []struct {
		name       string
		chatroomID uuid.UUID
		userID     uuid.UUID
		body       map[string]interface{}
		wantStatus int
	}{
		{
			name:       "success",
			chatroomID: chatroom.ID,
			userID:     user.ID,
			body:       map[string]interface{}{"content": "Hello, world!"},
			wantStatus: http.StatusCreated,
		},
		{
			name:       "missing content",
			chatroomID: chatroom.ID,
			userID:     user.ID,
			body:       map[string]interface{}{},
			wantStatus: http.StatusBadRequest,
		},
		{
			name:       "empty content",
			chatroomID: chatroom.ID,
			userID:     user.ID,
			body:       map[string]interface{}{"content": ""},
			wantStatus: http.StatusBadRequest,
		},
		{
			name:       "not a member",
			chatroomID: chatroom.ID,
			userID:     uuid.New(),
			body:       map[string]interface{}{"content": "Hello"},
			wantStatus: http.StatusForbidden,
		},
		{
			name:       "invalid chatroom",
			chatroomID: uuid.New(),
			userID:     user.ID,
			body:       map[string]interface{}{"content": "Hello"},
			wantStatus: http.StatusForbidden,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			body, _ := json.Marshal(tt.body)
			req := httptest.NewRequest(http.MethodPost, "/api/chatrooms/"+tt.chatroomID.String()+"/messages", bytes.NewReader(body))
			req.Header.Set("Content-Type", "application/json")

			rctx := chi.NewRouteContext()
			rctx.URLParams.Add("id", tt.chatroomID.String())
			req = req.WithContext(context.WithValue(req.Context(), chi.RouteCtxKey, rctx))
			req = req.WithContext(middleware.WithUserID(req.Context(), tt.userID.String()))

			rr := httptest.NewRecorder()
			handler.SendMessage(rr, req)

			if rr.Code != tt.wantStatus {
				t.Errorf("expected status %d, got %d: %s", tt.wantStatus, rr.Code, rr.Body.String())
			}

			if tt.wantStatus == http.StatusCreated {
				var response models.Message
				if err := json.Unmarshal(rr.Body.Bytes(), &response); err != nil {
					t.Fatalf("failed to unmarshal response: %v", err)
				}
				if response.Content != "Hello, world!" {
					t.Errorf("expected content 'Hello, world!', got '%s'", response.Content)
				}
			}
		})
	}
}

func TestMessageHandler_GetMessages(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	user := testutil.CreateTestUser(t, pool, "alice")
	chatroom := testutil.CreateTestChatroom(t, pool, user.ID, "Test Room")

	messageRepo := repository.NewMessageRepository(pool)
	chatroomRepo := repository.NewChatroomRepository(pool)
	messageService := service.NewMessageService(messageRepo, chatroomRepo)
	handler := NewMessageHandler(messageService, nil)

	// Create some messages
	for i := 0; i < 5; i++ {
		msg := &models.Message{
			ChatroomID: chatroom.ID,
			UserID:     user.ID,
			Content:    "Message",
		}
		messageRepo.Create(context.Background(), msg)
	}

	tests := []struct {
		name       string
		chatroomID uuid.UUID
		userID     uuid.UUID
		query      string
		wantStatus int
		wantCount  int
	}{
		{
			name:       "success - all messages",
			chatroomID: chatroom.ID,
			userID:     user.ID,
			query:      "",
			wantStatus: http.StatusOK,
			wantCount:  5,
		},
		{
			name:       "success - with limit",
			chatroomID: chatroom.ID,
			userID:     user.ID,
			query:      "?limit=2",
			wantStatus: http.StatusOK,
			wantCount:  2,
		},
		{
			name:       "not a member",
			chatroomID: chatroom.ID,
			userID:     uuid.New(),
			query:      "",
			wantStatus: http.StatusForbidden,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, "/api/chatrooms/"+tt.chatroomID.String()+"/messages"+tt.query, nil)

			rctx := chi.NewRouteContext()
			rctx.URLParams.Add("id", tt.chatroomID.String())
			req = req.WithContext(context.WithValue(req.Context(), chi.RouteCtxKey, rctx))
			req = req.WithContext(middleware.WithUserID(req.Context(), tt.userID.String()))

			rr := httptest.NewRecorder()
			handler.GetMessages(rr, req)

			if rr.Code != tt.wantStatus {
				t.Errorf("expected status %d, got %d: %s", tt.wantStatus, rr.Code, rr.Body.String())
			}

			if tt.wantStatus == http.StatusOK {
				var response models.MessagePage
				if err := json.Unmarshal(rr.Body.Bytes(), &response); err != nil {
					t.Fatalf("failed to unmarshal response: %v", err)
				}
				if len(response.Messages) != tt.wantCount {
					t.Errorf("expected %d messages, got %d", tt.wantCount, len(response.Messages))
				}
			}
		})
	}
}

func TestMessageHandler_EditMessage(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	alice := testutil.CreateTestUser(t, pool, "alice")
	bob := testutil.CreateTestUser(t, pool, "bob")
	chatroom := testutil.CreateTestChatroom(t, pool, alice.ID, "Test Room")

	// Add bob as member
	chatroomRepo := repository.NewChatroomRepository(pool)
	chatroomRepo.AddMember(context.Background(), chatroom.ID, bob.ID, models.RoleMember)

	messageRepo := repository.NewMessageRepository(pool)
	messageService := service.NewMessageService(messageRepo, chatroomRepo)
	handler := NewMessageHandler(messageService, nil)

	// Alice creates a message
	msg := &models.Message{
		ChatroomID: chatroom.ID,
		UserID:     alice.ID,
		Content:    "Original",
	}
	messageRepo.Create(context.Background(), msg)

	tests := []struct {
		name       string
		messageID  uuid.UUID
		userID     uuid.UUID
		body       map[string]interface{}
		wantStatus int
	}{
		{
			name:       "success - owner edits",
			messageID:  msg.ID,
			userID:     alice.ID,
			body:       map[string]interface{}{"content": "Updated"},
			wantStatus: http.StatusOK,
		},
		{
			name:       "forbidden - not owner",
			messageID:  msg.ID,
			userID:     bob.ID,
			body:       map[string]interface{}{"content": "Hacked"},
			wantStatus: http.StatusForbidden,
		},
		{
			name:       "not found",
			messageID:  uuid.New(),
			userID:     alice.ID,
			body:       map[string]interface{}{"content": "Updated"},
			wantStatus: http.StatusNotFound,
		},
		{
			name:       "empty content",
			messageID:  msg.ID,
			userID:     alice.ID,
			body:       map[string]interface{}{"content": ""},
			wantStatus: http.StatusBadRequest,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			body, _ := json.Marshal(tt.body)
			req := httptest.NewRequest(http.MethodPatch, "/api/messages/"+tt.messageID.String(), bytes.NewReader(body))
			req.Header.Set("Content-Type", "application/json")

			rctx := chi.NewRouteContext()
			rctx.URLParams.Add("id", tt.messageID.String())
			req = req.WithContext(context.WithValue(req.Context(), chi.RouteCtxKey, rctx))
			req = req.WithContext(middleware.WithUserID(req.Context(), tt.userID.String()))

			rr := httptest.NewRecorder()
			handler.EditMessage(rr, req)

			if rr.Code != tt.wantStatus {
				t.Errorf("expected status %d, got %d: %s", tt.wantStatus, rr.Code, rr.Body.String())
			}

			if tt.wantStatus == http.StatusOK {
				var response models.Message
				if err := json.Unmarshal(rr.Body.Bytes(), &response); err != nil {
					t.Fatalf("failed to unmarshal response: %v", err)
				}
				if !response.IsEdited {
					t.Error("expected IsEdited to be true")
				}
			}
		})
	}
}

func TestMessageHandler_DeleteMessage(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	alice := testutil.CreateTestUser(t, pool, "alice")
	bob := testutil.CreateTestUser(t, pool, "bob")
	chatroom := testutil.CreateTestChatroom(t, pool, alice.ID, "Test Room")

	chatroomRepo := repository.NewChatroomRepository(pool)
	chatroomRepo.AddMember(context.Background(), chatroom.ID, bob.ID, models.RoleMember)

	messageRepo := repository.NewMessageRepository(pool)
	messageService := service.NewMessageService(messageRepo, chatroomRepo)
	handler := NewMessageHandler(messageService, nil)

	// Alice creates a message
	msg := &models.Message{
		ChatroomID: chatroom.ID,
		UserID:     alice.ID,
		Content:    "To delete",
	}
	messageRepo.Create(context.Background(), msg)

	tests := []struct {
		name       string
		messageID  uuid.UUID
		userID     uuid.UUID
		wantStatus int
	}{
		{
			name:       "forbidden - not owner",
			messageID:  msg.ID,
			userID:     bob.ID,
			wantStatus: http.StatusForbidden,
		},
		{
			name:       "success - owner deletes",
			messageID:  msg.ID,
			userID:     alice.ID,
			wantStatus: http.StatusOK,
		},
		{
			name:       "not found - already deleted",
			messageID:  msg.ID,
			userID:     alice.ID,
			wantStatus: http.StatusNotFound,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodDelete, "/api/messages/"+tt.messageID.String(), nil)

			rctx := chi.NewRouteContext()
			rctx.URLParams.Add("id", tt.messageID.String())
			req = req.WithContext(context.WithValue(req.Context(), chi.RouteCtxKey, rctx))
			req = req.WithContext(middleware.WithUserID(req.Context(), tt.userID.String()))

			rr := httptest.NewRecorder()
			handler.DeleteMessage(rr, req)

			if rr.Code != tt.wantStatus {
				t.Errorf("expected status %d, got %d: %s", tt.wantStatus, rr.Code, rr.Body.String())
			}
		})
	}
}

func TestMessageHandler_MarkAsRead(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	alice := testutil.CreateTestUser(t, pool, "alice")
	bob := testutil.CreateTestUser(t, pool, "bob")
	chatroom := testutil.CreateTestChatroom(t, pool, alice.ID, "Test Room")

	chatroomRepo := repository.NewChatroomRepository(pool)
	chatroomRepo.AddMember(context.Background(), chatroom.ID, bob.ID, models.RoleMember)

	messageRepo := repository.NewMessageRepository(pool)
	messageService := service.NewMessageService(messageRepo, chatroomRepo)
	handler := NewMessageHandler(messageService, nil)

	// Alice creates a message
	msg := &models.Message{
		ChatroomID: chatroom.ID,
		UserID:     alice.ID,
		Content:    "Hello Bob",
	}
	messageRepo.Create(context.Background(), msg)

	tests := []struct {
		name       string
		messageID  uuid.UUID
		userID     uuid.UUID
		wantStatus int
	}{
		{
			name:       "success - bob marks as read",
			messageID:  msg.ID,
			userID:     bob.ID,
			wantStatus: http.StatusOK,
		},
		{
			name:       "not found",
			messageID:  uuid.New(),
			userID:     bob.ID,
			wantStatus: http.StatusNotFound,
		},
		{
			name:       "not a member",
			messageID:  msg.ID,
			userID:     uuid.New(),
			wantStatus: http.StatusForbidden,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodPost, "/api/messages/"+tt.messageID.String()+"/read", nil)

			rctx := chi.NewRouteContext()
			rctx.URLParams.Add("id", tt.messageID.String())
			req = req.WithContext(context.WithValue(req.Context(), chi.RouteCtxKey, rctx))
			req = req.WithContext(middleware.WithUserID(req.Context(), tt.userID.String()))

			rr := httptest.NewRecorder()
			handler.MarkAsRead(rr, req)

			if rr.Code != tt.wantStatus {
				t.Errorf("expected status %d, got %d: %s", tt.wantStatus, rr.Code, rr.Body.String())
			}
		})
	}
}

func TestMessageHandler_GetReadReceipts(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	alice := testutil.CreateTestUser(t, pool, "alice")
	bob := testutil.CreateTestUser(t, pool, "bob")
	chatroom := testutil.CreateTestChatroom(t, pool, alice.ID, "Test Room")

	chatroomRepo := repository.NewChatroomRepository(pool)
	chatroomRepo.AddMember(context.Background(), chatroom.ID, bob.ID, models.RoleMember)

	messageRepo := repository.NewMessageRepository(pool)
	messageService := service.NewMessageService(messageRepo, chatroomRepo)
	handler := NewMessageHandler(messageService, nil)

	// Alice creates a message
	msg := &models.Message{
		ChatroomID: chatroom.ID,
		UserID:     alice.ID,
		Content:    "Hello",
	}
	messageRepo.Create(context.Background(), msg)

	// Bob reads it
	messageRepo.MarkAsRead(context.Background(), msg.ID, bob.ID)

	req := httptest.NewRequest(http.MethodGet, "/api/messages/"+msg.ID.String()+"/receipts", nil)

	rctx := chi.NewRouteContext()
	rctx.URLParams.Add("id", msg.ID.String())
	req = req.WithContext(context.WithValue(req.Context(), chi.RouteCtxKey, rctx))
	req = req.WithContext(middleware.WithUserID(req.Context(), alice.ID.String()))

	rr := httptest.NewRecorder()
	handler.GetReadReceipts(rr, req)

	if rr.Code != http.StatusOK {
		t.Errorf("expected status %d, got %d: %s", http.StatusOK, rr.Code, rr.Body.String())
	}

	var response struct {
		Receipts []*models.MessageReadReceipt `json:"receipts"`
		Count    int                          `json:"count"`
	}
	if err := json.Unmarshal(rr.Body.Bytes(), &response); err != nil {
		t.Fatalf("failed to unmarshal response: %v", err)
	}

	if response.Count != 1 {
		t.Errorf("expected 1 receipt, got %d", response.Count)
	}
	if len(response.Receipts) != 1 {
		t.Fatalf("expected 1 receipt in array, got %d", len(response.Receipts))
	}
	if response.Receipts[0].UserID != bob.ID {
		t.Errorf("expected user ID %s, got %s", bob.ID, response.Receipts[0].UserID)
	}
}
