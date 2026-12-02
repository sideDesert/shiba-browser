package nats

import (
	"encoding/json"
	"fmt"
	"log"
	"time"

	"github.com/google/uuid"
	"github.com/nats-io/nats.go"

	"shiba/internal/models"
)

// Event types for WebSocket clients
const (
	EventNewMessage    = "message_new"
	EventEditMessage   = "message_edit"
	EventDeleteMessage = "message_delete"
	EventTyping        = "user_typing"
	EventReadReceipt   = "message_read"

	// Call events
	EventCallStarted       = "call_started"
	EventCallEnded         = "call_ended"
	EventParticipantJoined = "participant_joined"
	EventParticipantLeft   = "participant_left"
	EventParticipantMuted  = "participant_muted"

	// Browser events
	EventBrowserStarted = "browser_started"
	EventBrowserStopped = "browser_stopped"

	// Chatroom events
	EventMasterTransferred = "master_transferred"
	EventChatroomDeleted   = "chatroom_deleted"
	EventMemberLeft        = "member_left"
)

// Subject patterns for NATS pub/sub
const (
	SubjectChatroomPrefix = "chatroom."
	SubjectMessages       = ".messages"
	SubjectTyping         = ".typing"
	SubjectReadReceipts   = ".read"
	SubjectCalls          = ".calls"
	SubjectBrowser        = ".browser"
)

// Event represents a real-time event to be published
type Event struct {
	Type      string      `json:"type"`
	Data      interface{} `json:"data"`
	Timestamp time.Time   `json:"timestamp"`
}

// MessageEvent contains message data for new/edit events
type MessageEvent struct {
	ChatroomID uuid.UUID       `json:"chatroom_id"`
	Message    *models.Message `json:"message"`
}

// MessageDeleteEvent contains data for delete events
type MessageDeleteEvent struct {
	ChatroomID uuid.UUID `json:"chatroom_id"`
	MessageID  uuid.UUID `json:"message_id"`
}

// TypingEvent indicates a user is typing
type TypingEvent struct {
	ChatroomID uuid.UUID `json:"chatroom_id"`
	UserID     uuid.UUID `json:"user_id"`
}

// ReadReceiptEvent indicates a message was read
type ReadReceiptEvent struct {
	ChatroomID uuid.UUID `json:"chatroom_id"`
	MessageID  uuid.UUID `json:"message_id"`
	UserID     uuid.UUID `json:"user_id"`
	ReadAt     time.Time `json:"read_at"`
}

// CallEvent contains call data for start/end events
type CallEvent struct {
	ChatroomID uuid.UUID    `json:"chatroom_id"`
	Call       *models.Call `json:"call"`
}

// CallEndedEvent contains data when a call ends
type CallEndedEvent struct {
	ChatroomID uuid.UUID `json:"chatroom_id"`
	CallID     uuid.UUID `json:"call_id"`
}

// ParticipantEvent indicates a participant joined/left a call
type ParticipantEvent struct {
	ChatroomID uuid.UUID `json:"chatroom_id"`
	CallID     uuid.UUID `json:"call_id"`
	UserID     uuid.UUID `json:"user_id"`
}

// ParticipantMutedEvent indicates a participant was muted/unmuted
type ParticipantMutedEvent struct {
	ChatroomID uuid.UUID `json:"chatroom_id"`
	CallID     uuid.UUID `json:"call_id"`
	UserID     uuid.UUID `json:"user_id"`
	Muted      bool      `json:"muted"`
}

// BrowserEvent contains browser container data
type BrowserEvent struct {
	ChatroomID uuid.UUID                `json:"chatroom_id"`
	CallID     uuid.UUID                `json:"call_id"`
	Container  *models.BrowserContainer `json:"container,omitempty"`
}

// MasterTransferredEvent indicates master ownership was transferred
type MasterTransferredEvent struct {
	ChatroomID  uuid.UUID `json:"chatroom_id"`
	OldMasterID uuid.UUID `json:"old_master_id"`
	NewMasterID uuid.UUID `json:"new_master_id"`
}

// ChatroomDeletedEvent indicates a chatroom was deleted
type ChatroomDeletedEvent struct {
	ChatroomID uuid.UUID `json:"chatroom_id"`
	Reason     string    `json:"reason"`
}

// MemberLeftEvent indicates a member left a chatroom
type MemberLeftEvent struct {
	ChatroomID uuid.UUID `json:"chatroom_id"`
	UserID     uuid.UUID `json:"user_id"`
}

// Publisher handles publishing events to NATS
type Publisher struct {
	client *Client
	logger *log.Logger
}

// NewPublisher creates a new NATS publisher
func NewPublisher(client *Client, logger *log.Logger) *Publisher {
	return &Publisher{
		client: client,
		logger: logger,
	}
}

// getChatroomSubject returns the NATS subject for a chatroom's messages
func getChatroomSubject(chatroomID uuid.UUID, suffix string) string {
	return fmt.Sprintf("%s%s%s", SubjectChatroomPrefix, chatroomID.String(), suffix)
}

// publish sends an event to a NATS subject
func (p *Publisher) publish(subject string, event *Event) error {
	data, err := json.Marshal(event)
	if err != nil {
		return fmt.Errorf("failed to marshal event: %w", err)
	}

	if err := p.client.conn.Publish(subject, data); err != nil {
		return fmt.Errorf("failed to publish to %s: %w", subject, err)
	}

	return nil
}

// PublishNewMessage publishes a new message event
func (p *Publisher) PublishNewMessage(chatroomID uuid.UUID, message *models.Message) {
	event := &Event{
		Type: EventNewMessage,
		Data: &MessageEvent{
			ChatroomID: chatroomID,
			Message:    message,
		},
		Timestamp: time.Now(),
	}

	subject := getChatroomSubject(chatroomID, SubjectMessages)
	if err := p.publish(subject, event); err != nil {
		p.logger.Printf("failed to publish new message: %v", err)
	}
}

// PublishMessageEdit publishes a message edit event
func (p *Publisher) PublishMessageEdit(chatroomID uuid.UUID, message *models.Message) {
	event := &Event{
		Type: EventEditMessage,
		Data: &MessageEvent{
			ChatroomID: chatroomID,
			Message:    message,
		},
		Timestamp: time.Now(),
	}

	subject := getChatroomSubject(chatroomID, SubjectMessages)
	if err := p.publish(subject, event); err != nil {
		p.logger.Printf("failed to publish message edit: %v", err)
	}
}

// PublishMessageDelete publishes a message delete event
func (p *Publisher) PublishMessageDelete(chatroomID uuid.UUID, messageID uuid.UUID) {
	event := &Event{
		Type: EventDeleteMessage,
		Data: &MessageDeleteEvent{
			ChatroomID: chatroomID,
			MessageID:  messageID,
		},
		Timestamp: time.Now(),
	}

	subject := getChatroomSubject(chatroomID, SubjectMessages)
	if err := p.publish(subject, event); err != nil {
		p.logger.Printf("failed to publish message delete: %v", err)
	}
}

// PublishTyping publishes a typing indicator event
func (p *Publisher) PublishTyping(chatroomID uuid.UUID, userID uuid.UUID) {
	event := &Event{
		Type: EventTyping,
		Data: &TypingEvent{
			ChatroomID: chatroomID,
			UserID:     userID,
		},
		Timestamp: time.Now(),
	}

	subject := getChatroomSubject(chatroomID, SubjectTyping)
	if err := p.publish(subject, event); err != nil {
		p.logger.Printf("failed to publish typing event: %v", err)
	}
}

// PublishReadReceipt publishes a read receipt event
func (p *Publisher) PublishReadReceipt(chatroomID uuid.UUID, messageID uuid.UUID, userID uuid.UUID) {
	event := &Event{
		Type: EventReadReceipt,
		Data: &ReadReceiptEvent{
			ChatroomID: chatroomID,
			MessageID:  messageID,
			UserID:     userID,
			ReadAt:     time.Now(),
		},
		Timestamp: time.Now(),
	}

	subject := getChatroomSubject(chatroomID, SubjectReadReceipts)
	if err := p.publish(subject, event); err != nil {
		p.logger.Printf("failed to publish read receipt: %v", err)
	}
}

// Call Events

// PublishCallStarted publishes a call started event
func (p *Publisher) PublishCallStarted(chatroomID uuid.UUID, call *models.Call) {
	event := &Event{
		Type: EventCallStarted,
		Data: &CallEvent{
			ChatroomID: chatroomID,
			Call:       call,
		},
		Timestamp: time.Now(),
	}

	subject := getChatroomSubject(chatroomID, SubjectCalls)
	if err := p.publish(subject, event); err != nil {
		p.logger.Printf("failed to publish call started: %v", err)
	}
}

// PublishCallEnded publishes a call ended event
func (p *Publisher) PublishCallEnded(chatroomID uuid.UUID, callID uuid.UUID) {
	event := &Event{
		Type: EventCallEnded,
		Data: &CallEndedEvent{
			ChatroomID: chatroomID,
			CallID:     callID,
		},
		Timestamp: time.Now(),
	}

	subject := getChatroomSubject(chatroomID, SubjectCalls)
	if err := p.publish(subject, event); err != nil {
		p.logger.Printf("failed to publish call ended: %v", err)
	}
}

// PublishParticipantJoined publishes a participant joined event
func (p *Publisher) PublishParticipantJoined(chatroomID, callID, userID uuid.UUID) {
	event := &Event{
		Type: EventParticipantJoined,
		Data: &ParticipantEvent{
			ChatroomID: chatroomID,
			CallID:     callID,
			UserID:     userID,
		},
		Timestamp: time.Now(),
	}

	subject := getChatroomSubject(chatroomID, SubjectCalls)
	if err := p.publish(subject, event); err != nil {
		p.logger.Printf("failed to publish participant joined: %v", err)
	}
}

// PublishParticipantLeft publishes a participant left event
func (p *Publisher) PublishParticipantLeft(chatroomID, callID, userID uuid.UUID) {
	event := &Event{
		Type: EventParticipantLeft,
		Data: &ParticipantEvent{
			ChatroomID: chatroomID,
			CallID:     callID,
			UserID:     userID,
		},
		Timestamp: time.Now(),
	}

	subject := getChatroomSubject(chatroomID, SubjectCalls)
	if err := p.publish(subject, event); err != nil {
		p.logger.Printf("failed to publish participant left: %v", err)
	}
}

// PublishParticipantMuted publishes a participant muted/unmuted event
func (p *Publisher) PublishParticipantMuted(chatroomID, callID, userID uuid.UUID, muted bool) {
	event := &Event{
		Type: EventParticipantMuted,
		Data: &ParticipantMutedEvent{
			ChatroomID: chatroomID,
			CallID:     callID,
			UserID:     userID,
			Muted:      muted,
		},
		Timestamp: time.Now(),
	}

	subject := getChatroomSubject(chatroomID, SubjectCalls)
	if err := p.publish(subject, event); err != nil {
		p.logger.Printf("failed to publish participant muted: %v", err)
	}
}

// Browser Events

// PublishBrowserStarted publishes a browser started event
func (p *Publisher) PublishBrowserStarted(chatroomID, callID uuid.UUID, container *models.BrowserContainer) {
	event := &Event{
		Type: EventBrowserStarted,
		Data: &BrowserEvent{
			ChatroomID: chatroomID,
			CallID:     callID,
			Container:  container,
		},
		Timestamp: time.Now(),
	}

	subject := getChatroomSubject(chatroomID, SubjectBrowser)
	if err := p.publish(subject, event); err != nil {
		p.logger.Printf("failed to publish browser started: %v", err)
	}
}

// PublishBrowserStopped publishes a browser stopped event
func (p *Publisher) PublishBrowserStopped(chatroomID, callID uuid.UUID) {
	event := &Event{
		Type: EventBrowserStopped,
		Data: &BrowserEvent{
			ChatroomID: chatroomID,
			CallID:     callID,
		},
		Timestamp: time.Now(),
	}

	subject := getChatroomSubject(chatroomID, SubjectBrowser)
	if err := p.publish(subject, event); err != nil {
		p.logger.Printf("failed to publish browser stopped: %v", err)
	}
}

// Chatroom Events

// PublishMasterTransferred publishes a master transferred event
func (p *Publisher) PublishMasterTransferred(chatroomID, oldMasterID, newMasterID uuid.UUID) {
	event := &Event{
		Type: EventMasterTransferred,
		Data: &MasterTransferredEvent{
			ChatroomID:  chatroomID,
			OldMasterID: oldMasterID,
			NewMasterID: newMasterID,
		},
		Timestamp: time.Now(),
	}

	subject := getChatroomSubject(chatroomID, SubjectMessages)
	if err := p.publish(subject, event); err != nil {
		p.logger.Printf("failed to publish master transferred: %v", err)
	}
}

// PublishChatroomDeleted publishes a chatroom deleted event
func (p *Publisher) PublishChatroomDeleted(chatroomID uuid.UUID, reason string) {
	event := &Event{
		Type: EventChatroomDeleted,
		Data: &ChatroomDeletedEvent{
			ChatroomID: chatroomID,
			Reason:     reason,
		},
		Timestamp: time.Now(),
	}

	subject := getChatroomSubject(chatroomID, SubjectMessages)
	if err := p.publish(subject, event); err != nil {
		p.logger.Printf("failed to publish chatroom deleted: %v", err)
	}
}

// PublishMemberLeft publishes a member left event
func (p *Publisher) PublishMemberLeft(chatroomID, userID uuid.UUID) {
	event := &Event{
		Type: EventMemberLeft,
		Data: &MemberLeftEvent{
			ChatroomID: chatroomID,
			UserID:     userID,
		},
		Timestamp: time.Now(),
	}

	subject := getChatroomSubject(chatroomID, SubjectMessages)
	if err := p.publish(subject, event); err != nil {
		p.logger.Printf("failed to publish member left: %v", err)
	}
}

// Subscriber handles subscribing to NATS events
type Subscriber struct {
	client        *Client
	logger        *log.Logger
	subscriptions []*nats.Subscription
}

// NewSubscriber creates a new NATS subscriber
func NewSubscriber(client *Client, logger *log.Logger) *Subscriber {
	return &Subscriber{
		client:        client,
		logger:        logger,
		subscriptions: make([]*nats.Subscription, 0),
	}
}

// SubscribeToChatroom subscribes to all events for a chatroom
func (s *Subscriber) SubscribeToChatroom(chatroomID uuid.UUID, handler func(*Event)) error {
	// Subscribe to messages
	msgSubject := getChatroomSubject(chatroomID, SubjectMessages)
	msgSub, err := s.client.conn.Subscribe(msgSubject, func(msg *nats.Msg) {
		var event Event
		if err := json.Unmarshal(msg.Data, &event); err != nil {
			s.logger.Printf("failed to unmarshal message event: %v", err)
			return
		}
		handler(&event)
	})
	if err != nil {
		return fmt.Errorf("failed to subscribe to %s: %w", msgSubject, err)
	}
	s.subscriptions = append(s.subscriptions, msgSub)

	// Subscribe to typing
	typingSubject := getChatroomSubject(chatroomID, SubjectTyping)
	typingSub, err := s.client.conn.Subscribe(typingSubject, func(msg *nats.Msg) {
		var event Event
		if err := json.Unmarshal(msg.Data, &event); err != nil {
			s.logger.Printf("failed to unmarshal typing event: %v", err)
			return
		}
		handler(&event)
	})
	if err != nil {
		return fmt.Errorf("failed to subscribe to %s: %w", typingSubject, err)
	}
	s.subscriptions = append(s.subscriptions, typingSub)

	// Subscribe to read receipts
	readSubject := getChatroomSubject(chatroomID, SubjectReadReceipts)
	readSub, err := s.client.conn.Subscribe(readSubject, func(msg *nats.Msg) {
		var event Event
		if err := json.Unmarshal(msg.Data, &event); err != nil {
			s.logger.Printf("failed to unmarshal read receipt event: %v", err)
			return
		}
		handler(&event)
	})
	if err != nil {
		return fmt.Errorf("failed to subscribe to %s: %w", readSubject, err)
	}
	s.subscriptions = append(s.subscriptions, readSub)

	return nil
}

// UnsubscribeFromChatroom removes subscription for a specific chatroom
func (s *Subscriber) UnsubscribeFromChatroom(chatroomID uuid.UUID) error {
	prefix := getChatroomSubject(chatroomID, "")
	var remaining []*nats.Subscription

	for _, sub := range s.subscriptions {
		if len(sub.Subject) >= len(prefix) && sub.Subject[:len(prefix)] == prefix {
			if err := sub.Unsubscribe(); err != nil {
				s.logger.Printf("failed to unsubscribe from %s: %v", sub.Subject, err)
			}
		} else {
			remaining = append(remaining, sub)
		}
	}

	s.subscriptions = remaining
	return nil
}

// UnsubscribeAll removes all subscriptions
func (s *Subscriber) UnsubscribeAll() {
	for _, sub := range s.subscriptions {
		if err := sub.Unsubscribe(); err != nil {
			s.logger.Printf("failed to unsubscribe from %s: %v", sub.Subject, err)
		}
	}
	s.subscriptions = nil
}
