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

const (
	EventNewMessage    = "message_new"
	EventEditMessage   = "message_edit"
	EventDeleteMessage = "message_delete"
	EventTyping        = "user_typing"
	EventReadReceipt   = "message_read"

	EventScreeningChanged  = "screening_changed"
	EventCallStarted       = "call_started"
	EventCallEnded         = "call_ended"
	EventParticipantJoined = "participant_joined"
	EventParticipantLeft   = "participant_left"
	EventParticipantMuted  = "participant_muted"

	EventBrowserStarted = "browser_started"
	EventBrowserStopped = "browser_stopped"

	EventMasterTransferred = "master_transferred"
	EventChatroomDeleted   = "chatroom_deleted"
	EventMembershipChanged = "membership_changed"
	EventMemberLeft        = "member_left"
)

const (
	SubjectChatroomPrefix = "chatroom."
	SubjectMessages       = ".messages"
	SubjectTyping         = ".typing"
	SubjectReadReceipts   = ".read"
	SubjectCalls          = ".calls"
	SubjectBrowser        = ".browser"
)

type Event struct {
	Type      string      `json:"type"`
	Data      interface{} `json:"data"`
	Timestamp time.Time   `json:"timestamp"`
}

type MessageEvent struct {
	ChatroomID uuid.UUID       `json:"chatroom_id"`
	Message    *models.Message `json:"message"`
}

type MessageDeleteEvent struct {
	ChatroomID uuid.UUID `json:"chatroom_id"`
	MessageID  uuid.UUID `json:"message_id"`
}

type TypingEvent struct {
	ChatroomID uuid.UUID `json:"chatroom_id"`
	UserID     uuid.UUID `json:"user_id"`
}

type ReadReceiptEvent struct {
	ChatroomID uuid.UUID `json:"chatroom_id"`
	MessageID  uuid.UUID `json:"message_id"`
	UserID     uuid.UUID `json:"user_id"`
	ReadAt     time.Time `json:"read_at"`
}

type CallEvent struct {
	ChatroomID uuid.UUID    `json:"chatroom_id"`
	Call       *models.Call `json:"call"`
}

type CallEndedEvent struct {
	ChatroomID uuid.UUID `json:"chatroom_id"`
	CallID     uuid.UUID `json:"call_id"`
}

type ParticipantEvent struct {
	ChatroomID uuid.UUID `json:"chatroom_id"`
	CallID     uuid.UUID `json:"call_id"`
	UserID     uuid.UUID `json:"user_id"`
}

type ParticipantMutedEvent struct {
	ChatroomID uuid.UUID `json:"chatroom_id"`
	CallID     uuid.UUID `json:"call_id"`
	UserID     uuid.UUID `json:"user_id"`
	Muted      bool      `json:"muted"`
}

type BrowserEvent struct {
	ChatroomID uuid.UUID                `json:"chatroom_id"`
	CallID     uuid.UUID                `json:"call_id"`
	Container  *models.BrowserContainer `json:"container,omitempty"`
}

type MasterTransferredEvent struct {
	ChatroomID  uuid.UUID `json:"chatroom_id"`
	OldMasterID uuid.UUID `json:"old_master_id"`
	NewMasterID uuid.UUID `json:"new_master_id"`
}

type ChatroomDeletedEvent struct {
	ChatroomID uuid.UUID `json:"chatroom_id"`
	Reason     string    `json:"reason"`
}

type MemberLeftEvent struct {
	ChatroomID uuid.UUID `json:"chatroom_id"`
	UserID     uuid.UUID `json:"user_id"`
}

type Publisher struct {
	client *Client
	logger *log.Logger
}

func NewPublisher(client *Client, logger *log.Logger) *Publisher {
	return &Publisher{
		client: client,
		logger: logger,
	}
}

func getChatroomSubject(chatroomID uuid.UUID, suffix string) string {
	return fmt.Sprintf("%s%s%s", SubjectChatroomPrefix, chatroomID.String(), suffix)
}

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

func (p *Publisher) PublishNewMessage(chatroomID uuid.UUID, message *models.Message) {
	p.publishRoomEvent(chatroomID, SubjectMessages, EventNewMessage, "new message", &MessageEvent{ChatroomID: chatroomID, Message: message})
}

func (p *Publisher) PublishMessageEdit(chatroomID uuid.UUID, message *models.Message) {
	p.publishRoomEvent(chatroomID, SubjectMessages, EventEditMessage, "message edit", &MessageEvent{ChatroomID: chatroomID, Message: message})
}

func (p *Publisher) PublishMessageDelete(chatroomID uuid.UUID, messageID uuid.UUID) {
	p.publishRoomEvent(chatroomID, SubjectMessages, EventDeleteMessage, "message delete", &MessageDeleteEvent{ChatroomID: chatroomID, MessageID: messageID})
}

func (p *Publisher) PublishTyping(chatroomID uuid.UUID, userID uuid.UUID) {
	p.publishRoomEvent(chatroomID, SubjectTyping, EventTyping, "typing event", &TypingEvent{ChatroomID: chatroomID, UserID: userID})
}

func (p *Publisher) PublishReadReceipt(chatroomID uuid.UUID, messageID uuid.UUID, userID uuid.UUID) {
	p.publishRoomEvent(chatroomID, SubjectReadReceipts, EventReadReceipt, "read receipt", &ReadReceiptEvent{
		ChatroomID: chatroomID,
		MessageID:  messageID,
		UserID:     userID,
		ReadAt:     time.Now(),
	})
}

func (p *Publisher) PublishCallStarted(chatroomID uuid.UUID, call *models.Call) {
	p.publishRoomEvent(chatroomID, SubjectCalls, EventCallStarted, "call started", &CallEvent{ChatroomID: chatroomID, Call: call})
}

func (p *Publisher) PublishCallEnded(chatroomID uuid.UUID, callID uuid.UUID) {
	p.publishRoomEvent(chatroomID, SubjectCalls, EventCallEnded, "call ended", &CallEndedEvent{ChatroomID: chatroomID, CallID: callID})
}

func (p *Publisher) PublishScreeningChanged(id uuid.UUID) {
	p.publishRoomEvent(id, SubjectCalls, EventScreeningChanged, "screening changed", map[string]uuid.UUID{"chatroom_id": id})
}

func (p *Publisher) PublishParticipantJoined(chatroomID, callID, userID uuid.UUID) {
	p.publishRoomEvent(chatroomID, SubjectCalls, EventParticipantJoined, "participant joined", &ParticipantEvent{
		ChatroomID: chatroomID,
		CallID:     callID,
		UserID:     userID,
	})
}

func (p *Publisher) PublishParticipantLeft(chatroomID, callID, userID uuid.UUID) {
	p.publishRoomEvent(chatroomID, SubjectCalls, EventParticipantLeft, "participant left", &ParticipantEvent{
		ChatroomID: chatroomID,
		CallID:     callID,
		UserID:     userID,
	})
}

func (p *Publisher) PublishParticipantMuted(chatroomID, callID, userID uuid.UUID, muted bool) {
	p.publishRoomEvent(chatroomID, SubjectCalls, EventParticipantMuted, "participant muted", &ParticipantMutedEvent{
		ChatroomID: chatroomID,
		CallID:     callID,
		UserID:     userID,
		Muted:      muted,
	})
}

func (p *Publisher) PublishBrowserStarted(chatroomID, callID uuid.UUID, container *models.BrowserContainer) {
	p.publishRoomEvent(chatroomID, SubjectBrowser, EventBrowserStarted, "browser started", &BrowserEvent{
		ChatroomID: chatroomID,
		CallID:     callID,
		Container:  container,
	})
}

func (p *Publisher) PublishBrowserStopped(chatroomID, callID uuid.UUID) {
	p.publishRoomEvent(chatroomID, SubjectBrowser, EventBrowserStopped, "browser stopped", &BrowserEvent{ChatroomID: chatroomID, CallID: callID})
}

func (p *Publisher) PublishMasterTransferred(chatroomID, oldMasterID, newMasterID uuid.UUID) {
	p.publishRoomEvent(chatroomID, SubjectMessages, EventMasterTransferred, "master transferred", &MasterTransferredEvent{
		ChatroomID:  chatroomID,
		OldMasterID: oldMasterID,
		NewMasterID: newMasterID,
	})
}

func (p *Publisher) PublishChatroomDeleted(chatroomID uuid.UUID, reason string) {
	p.publishRoomEvent(chatroomID, SubjectMessages, EventChatroomDeleted, "chatroom deleted", &ChatroomDeletedEvent{ChatroomID: chatroomID, Reason: reason})
}

func (p *Publisher) PublishMembershipChanged(id uuid.UUID) {
	p.publishRoomEvent(id, SubjectMessages, EventMembershipChanged, "membership changed", map[string]uuid.UUID{"chatroom_id": id})
}

func (p *Publisher) PublishMemberLeft(chatroomID, userID uuid.UUID) {
	p.publishRoomEvent(chatroomID, SubjectMessages, EventMemberLeft, "member left", &MemberLeftEvent{ChatroomID: chatroomID, UserID: userID})
}

func (p *Publisher) publishRoomEvent(roomID uuid.UUID, suffix, eventType, label string, data any) {
	subject := getChatroomSubject(roomID, suffix)
	if err := p.publish(subject, &Event{Type: eventType, Data: data, Timestamp: time.Now()}); err != nil {
		p.logger.Printf("failed to publish %s: %v", label, err)
	}
}

type Subscriber struct {
	client        *Client
	logger        *log.Logger
	subscriptions map[uuid.UUID][]*nats.Subscription
}

func NewSubscriber(client *Client, logger *log.Logger) *Subscriber {
	return &Subscriber{
		client:        client,
		logger:        logger,
		subscriptions: make(map[uuid.UUID][]*nats.Subscription),
	}
}

func (s *Subscriber) SubscribeToChatroom(chatroomID uuid.UUID, handler func(*Event)) error {
	if _, active := s.subscriptions[chatroomID]; active {
		return nil
	}
	var topics []*nats.Subscription
	for _, topic := range []struct{ suffix, label string }{
		{SubjectMessages, "message"},
		{SubjectTyping, "typing"},
		{SubjectCalls, "call"},
		{SubjectBrowser, "browser"},
		{SubjectReadReceipts, "read receipt"},
	} {
		subject := getChatroomSubject(chatroomID, topic.suffix)
		sub, err := s.client.conn.Subscribe(subject, func(msg *nats.Msg) {
			var event Event
			if err := json.Unmarshal(msg.Data, &event); err != nil {
				s.logger.Printf("failed to unmarshal %s event: %v", topic.label, err)
				return
			}
			// Room clients only need a refresh hint, never pod or call metadata.
			if topic.suffix == SubjectCalls || topic.suffix == SubjectBrowser {
				event.Data = map[string]uuid.UUID{"chatroom_id": chatroomID}
			}
			handler(&event)
		})
		if err != nil {
			s.unsubscribe(topics)
			return fmt.Errorf("failed to subscribe to %s: %w", subject, err)
		}
		topics = append(topics, sub)
	}
	s.subscriptions[chatroomID] = topics
	return nil
}

func (s *Subscriber) unsubscribe(topics []*nats.Subscription) {
	for _, sub := range topics {
		if err := sub.Unsubscribe(); err != nil {
			s.logger.Printf("failed to unsubscribe from %s: %v", sub.Subject, err)
		}
	}
}

func (s *Subscriber) UnsubscribeFromChatroom(chatroomID uuid.UUID) error {
	s.unsubscribe(s.subscriptions[chatroomID])
	delete(s.subscriptions, chatroomID)
	return nil
}

func (s *Subscriber) UnsubscribeAll() {
	for id := range s.subscriptions {
		s.UnsubscribeFromChatroom(id)
	}
}
