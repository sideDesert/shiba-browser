package ws

import (
	"time"

	"github.com/google/uuid"
)

const (
	ClientEventSubscribe   = "subscribe"
	ClientEventUnsubscribe = "unsubscribe"
	ClientEventTyping      = "typing"
	ClientEventPing        = "ping"
)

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

type ClientMessage struct {
	Type       string    `json:"type"`
	ChatroomID uuid.UUID `json:"chatroom_id,omitempty"`
}

type ServerMessage struct {
	Type      string      `json:"type"`
	Data      interface{} `json:"data,omitempty"`
	Timestamp time.Time   `json:"timestamp"`
}

type ErrorData struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

type SubscriptionData struct {
	ChatroomID uuid.UUID `json:"chatroom_id"`
}

func NewServerMessage(eventType string, data interface{}) *ServerMessage {
	return &ServerMessage{
		Type:      eventType,
		Data:      data,
		Timestamp: time.Now(),
	}
}

func NewErrorMessage(code, message string) *ServerMessage {
	return NewServerMessage(ServerEventError, &ErrorData{
		Code:    code,
		Message: message,
	})
}

func NewSubscribedMessage(chatroomID uuid.UUID) *ServerMessage {
	return NewServerMessage(ServerEventSubscribed, &SubscriptionData{
		ChatroomID: chatroomID,
	})
}

func NewUnsubscribedMessage(chatroomID uuid.UUID) *ServerMessage {
	return NewServerMessage(ServerEventUnsubscribed, &SubscriptionData{
		ChatroomID: chatroomID,
	})
}

func NewPongMessage() *ServerMessage {
	return NewServerMessage(ServerEventPong, nil)
}
