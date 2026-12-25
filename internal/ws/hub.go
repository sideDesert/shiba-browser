package ws

import (
	"context"
	"encoding/json"
	"log"
	"sync"

	"github.com/google/uuid"

	"shiba/internal/nats"
	"shiba/internal/repository"
)

type SubscribeRequest struct {
	client     *Client
	chatroomID uuid.UUID
}

type UnsubscribeRequest struct {
	client     *Client
	chatroomID uuid.UUID
}

type TypingRequest struct {
	client     *Client
	chatroomID uuid.UUID
}

type roomSubscriber interface {
	SubscribeToChatroom(uuid.UUID, func(*nats.Event)) error
	UnsubscribeFromChatroom(uuid.UUID) error
	UnsubscribeAll()
}

type Hub struct {
	clients map[uuid.UUID]map[*Client]bool
	mu      sync.RWMutex

	chatrooms  map[uuid.UUID]map[*Client]bool
	chatroomMu sync.RWMutex

	unregister  chan *Client
	subscribe   chan *SubscribeRequest
	unsubscribe chan *UnsubscribeRequest
	typing      chan *TypingRequest

	natsSubscriber roomSubscriber
	publisher      *nats.Publisher
	chatroomRepo   *repository.ChatroomRepository
	logger         *log.Logger

	stop sync.Once
	done chan struct{}
}

func NewHub(natsClient *nats.Client, publisher *nats.Publisher, chatroomRepo *repository.ChatroomRepository, logger *log.Logger) *Hub {
	return &Hub{
		clients:        make(map[uuid.UUID]map[*Client]bool),
		chatrooms:      make(map[uuid.UUID]map[*Client]bool),
		unregister:     make(chan *Client),
		subscribe:      make(chan *SubscribeRequest),
		unsubscribe:    make(chan *UnsubscribeRequest),
		typing:         make(chan *TypingRequest),
		natsSubscriber: nats.NewSubscriber(natsClient, logger),
		publisher:      publisher,
		chatroomRepo:   chatroomRepo,
		logger:         logger,
		done:           make(chan struct{}),
	}
}

func (h *Hub) Run() {
	for {
		select {
		case client := <-h.unregister:
			h.unregisterClient(client)

		case req := <-h.subscribe:
			h.handleSubscribe(req)

		case req := <-h.unsubscribe:
			h.handleUnsubscribe(req)

		case req := <-h.typing:
			h.handleTyping(req)

		case <-h.done:
			h.shutdown()
			return
		}
	}
}

func (h *Hub) Stop() {
	h.stop.Do(func() { close(h.done) })
}

func (h *Hub) Register(client *Client) {
	h.mu.Lock()
	defer h.mu.Unlock()
	select {
	case <-h.done:
		client.close()
		return
	default:
	}
	if !client.activate() {
		return
	}
	if h.clients[client.userID] == nil {
		h.clients[client.userID] = make(map[*Client]bool)
	}
	h.clients[client.userID][client] = true

	h.logger.Printf("client registered: user=%s", client.userID)
}

func (h *Hub) unregisterClient(client *Client) {
	h.mu.Lock()
	clients := h.clients[client.userID]
	if !clients[client] {
		h.mu.Unlock()
		return
	}
	delete(clients, client)
	if len(clients) == 0 {
		delete(h.clients, client.userID)
	}
	h.mu.Unlock()

	for _, id := range client.GetSubscriptions() {
		h.detach(client, id)
	}
	client.close()
	h.logger.Printf("client unregistered: user=%s", client.userID)
}

func (h *Hub) handleSubscribe(req *SubscribeRequest) {
	client := req.client
	chatroomID := req.chatroomID

	if !client.isOnline() {
		return
	}
	member, err := h.chatroomRepo.IsMember(context.Background(), chatroomID, client.userID)
	if err != nil || !member {
		client.Send(NewErrorMessage("not_member", "you are not a member of this chatroom"))
		return
	}

	if err := h.attach(client, chatroomID); err != nil {
		h.logger.Printf("failed to subscribe to NATS for chatroom %s: %v", chatroomID, err)
		client.Send(NewErrorMessage("subscription_failed", "could not subscribe to this chatroom"))
		return
	}
	client.Send(NewSubscribedMessage(chatroomID))

	h.logger.Printf("client subscribed: user=%s, chatroom=%s", client.userID, chatroomID)
}

// Only the hub loop changes room membership. Publish the first member
// after all topics are ready, and release them when the last member leaves.
func (h *Hub) attach(client *Client, id uuid.UUID) error {
	h.chatroomMu.Lock()
	defer h.chatroomMu.Unlock()
	if h.chatrooms[id] == nil {
		if err := h.natsSubscriber.SubscribeToChatroom(id, func(event *nats.Event) {
			h.broadcastToChatroom(id, event)
		}); err != nil {
			return err
		}
		h.chatrooms[id] = make(map[*Client]bool)
	}
	h.chatrooms[id][client] = true
	client.Subscribe(id)
	return nil
}

func (h *Hub) detach(client *Client, id uuid.UUID) {
	h.chatroomMu.Lock()
	defer h.chatroomMu.Unlock()
	clients := h.chatrooms[id]
	if !clients[client] {
		return
	}
	delete(clients, client)
	client.Unsubscribe(id)
	if len(clients) == 0 {
		delete(h.chatrooms, id)
		h.natsSubscriber.UnsubscribeFromChatroom(id)
	}
}

func (h *Hub) handleUnsubscribe(req *UnsubscribeRequest) {
	client := req.client
	chatroomID := req.chatroomID

	h.detach(client, chatroomID)
	client.Send(NewUnsubscribedMessage(chatroomID))

	h.logger.Printf("client unsubscribed: user=%s, chatroom=%s", client.userID, chatroomID)
}

func (h *Hub) handleTyping(req *TypingRequest) {
	client := req.client
	chatroomID := req.chatroomID

	if !client.isOnline() {
		return
	}
	member, err := h.chatroomRepo.IsMember(context.Background(), chatroomID, client.userID)
	if err != nil || !member || !client.IsSubscribed(chatroomID) {
		client.Send(NewErrorMessage("not_subscribed", "not subscribed to this chatroom"))
		return
	}

	if h.publisher != nil {
		h.publisher.PublishTyping(chatroomID, client.userID)
	}
}

func (h *Hub) broadcastToChatroom(chatroomID uuid.UUID, event *nats.Event) {
	members, err := h.chatroomRepo.ActiveMemberIDs(context.Background(), chatroomID)
	if err != nil {
		h.logger.Printf("membership check failed: %v", err)
		return
	}
	h.chatroomMu.RLock()
	defer h.chatroomMu.RUnlock()
	clients := h.chatrooms[chatroomID]
	if len(clients) == 0 {
		return
	}

	msg := &ServerMessage{
		Type:      event.Type,
		Data:      event.Data,
		Timestamp: event.Timestamp,
	}

	data, err := json.Marshal(msg)
	if err != nil {
		h.logger.Printf("failed to marshal broadcast message: %v", err)
		return
	}

	for client := range clients {
		if members[client.userID] || event.Type == nats.EventChatroomDeleted {
			client.enqueue(data, dropOnOverflow)
		} else if event.Type == nats.EventMembershipChanged || event.Type == nats.EventMemberLeft {
			// Removed clients may only receive a hint to discard their own room.
			client.Send(NewServerMessage("access_revoked", SubscriptionData{ChatroomID: chatroomID}))
		}
	}
}

func (h *Hub) BroadcastToUser(userID uuid.UUID, msg *ServerMessage) {
	h.mu.RLock()
	defer h.mu.RUnlock()
	for client := range h.clients[userID] {
		client.Send(msg)
	}
}

func (h *Hub) GetOnlineUsers() []uuid.UUID {
	h.mu.RLock()
	defer h.mu.RUnlock()

	users := make([]uuid.UUID, 0, len(h.clients))
	for userID := range h.clients {
		users = append(users, userID)
	}
	return users
}

func (h *Hub) IsUserOnline(userID uuid.UUID) bool {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return len(h.clients[userID]) > 0
}

func (h *Hub) GetChatroomSubscriberCount(chatroomID uuid.UUID) int {
	h.chatroomMu.RLock()
	defer h.chatroomMu.RUnlock()
	return len(h.chatrooms[chatroomID])
}

func (h *Hub) shutdown() {
	h.mu.Lock()
	for _, clients := range h.clients {
		for client := range clients {
			client.close()
		}
	}
	h.clients = make(map[uuid.UUID]map[*Client]bool)
	h.mu.Unlock()

	h.chatroomMu.Lock()
	h.chatrooms = make(map[uuid.UUID]map[*Client]bool)
	h.chatroomMu.Unlock()

	if h.natsSubscriber != nil {
		h.natsSubscriber.UnsubscribeAll()
	}

	h.logger.Println("hub shutdown complete")
}
