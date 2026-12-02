package models

import (
	"time"

	"github.com/google/uuid"
)

type Message struct {
	ID         uuid.UUID `json:"id"`
	ChatroomID uuid.UUID `json:"chatroom_id"`
	UserID     uuid.UUID `json:"user_id"`
	Content    string    `json:"content"`
	IsEdited   bool      `json:"is_edited"`
	IsDeleted  bool      `json:"is_deleted"`
	CreatedAt  time.Time `json:"created_at"`
	UpdatedAt  time.Time `json:"updated_at"`

	// Populated on fetch
	User      *User                 `json:"user,omitempty"`
	ReadBy    []*MessageReadReceipt `json:"read_by,omitempty"`
	ReadCount int                   `json:"read_count,omitempty"`
}

type MessageReadReceipt struct {
	ID        uuid.UUID `json:"id"`
	MessageID uuid.UUID `json:"message_id"`
	UserID    uuid.UUID `json:"user_id"`
	ReadAt    time.Time `json:"read_at"`

	// Populated on fetch
	User *User `json:"user,omitempty"`
}

type SendMessageInput struct {
	Content string `json:"content"`
}

type EditMessageInput struct {
	Content string `json:"content"`
}

// Pagination
type MessagePage struct {
	Messages   []*Message `json:"messages"`
	NextCursor string     `json:"next_cursor,omitempty"`
	HasMore    bool       `json:"has_more"`
}
