package ws

import (
	"time"

	"github.com/google/uuid"
)

// Client -> Server event types
const (
	ClientEventSubscribe   = "subscribe"
	ClientEventUnsubscribe = "unsubscribe"
	ClientEventTyping      = "typing"
	ClientEventPing        = "ping"
)

// Server -> Client event types
const (
	ServerEventNewMessage    = "message_new"
	ServerEventEditMessage   = "message_edit"
	ServerEventDeleteMessage = "message_delete"
	ServerEventUserTyping    = "user_typing"
	ServerEventReadReceipt   = "message_read"
	ServerEventCallStarted   = "call_started"
	ServerEventCallEnded     = "call_ended"
	ServerEventMemberJoined  = "member_joined"
	ServerEventMemberLeft    = "member_left"
	ServerEventBrowserStart  = "browser_started"
	ServerEventBrowserStop   = "browser_stopped"
	ServerEventFriendRequest = "friend_request"
	ServerEventPong          = "pong"
	ServerEventError         = "error"
	ServerEventSubscribed    = "subscribed"
	ServerEventUnsubscribed  = "unsubscribed"
)

// ClientMessage represents a message from client to server
type ClientMessage struct {
	Type       string    `json:"type"`
	ChatroomID uuid.UUID `json:"chatroom_id,omitempty"`
}

// ServerMessage represents a message from server to client
type ServerMessage struct {
	Type      string      `json:"type"`
	Data      interface{} `json:"data,omitempty"`
	Timestamp time.Time   `json:"timestamp"`
}

// ErrorData represents error information
type ErrorData struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

// SubscriptionData represents subscription confirmation
type SubscriptionData struct {
	ChatroomID uuid.UUID `json:"chatroom_id"`
}

// NewServerMessage creates a new server message with current timestamp
func NewServerMessage(eventType string, data interface{}) *ServerMessage {
	return &ServerMessage{
		Type:      eventType,
		Data:      data,
		Timestamp: time.Now(),
	}
}

// NewErrorMessage creates an error message
func NewErrorMessage(code, message string) *ServerMessage {
	return NewServerMessage(ServerEventError, &ErrorData{
		Code:    code,
		Message: message,
	})
}

// NewSubscribedMessage creates a subscription confirmation message
func NewSubscribedMessage(chatroomID uuid.UUID) *ServerMessage {
	return NewServerMessage(ServerEventSubscribed, &SubscriptionData{
		ChatroomID: chatroomID,
	})
}

// NewUnsubscribedMessage creates an unsubscription confirmation message
func NewUnsubscribedMessage(chatroomID uuid.UUID) *ServerMessage {
	return NewServerMessage(ServerEventUnsubscribed, &SubscriptionData{
		ChatroomID: chatroomID,
	})
}

// NewPongMessage creates a pong response
func NewPongMessage() *ServerMessage {
	return NewServerMessage(ServerEventPong, nil)
}
