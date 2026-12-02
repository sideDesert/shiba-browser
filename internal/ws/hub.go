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

// SubscribeRequest represents a request to subscribe to a chatroom
type SubscribeRequest struct {
	client     *Client
	chatroomID uuid.UUID
}

// UnsubscribeRequest represents a request to unsubscribe from a chatroom
type UnsubscribeRequest struct {
	client     *Client
	chatroomID uuid.UUID
}

// TypingRequest represents a typing indicator request
type TypingRequest struct {
	client     *Client
	chatroomID uuid.UUID
}

// Hub maintains the set of active clients and broadcasts messages
type Hub struct {
	// Registered clients by user ID
	clients map[uuid.UUID]map[*Client]bool
	mu      sync.RWMutex

	// Chatroom subscriptions: chatroomID -> set of clients
	chatrooms  map[uuid.UUID]map[*Client]bool
	chatroomMu sync.RWMutex

	// Channels for client operations
	register    chan *Client
	unregister  chan *Client
	subscribe   chan *SubscribeRequest
	unsubscribe chan *UnsubscribeRequest
	typing      chan *TypingRequest

	// Dependencies
	natsClient     *nats.Client
	natsSubscriber *nats.Subscriber
	publisher      *nats.Publisher
	chatroomRepo   *repository.ChatroomRepository
	logger         *log.Logger

	// Shutdown
	done chan struct{}
}

// NewHub creates a new WebSocket hub
func NewHub(natsClient *nats.Client, publisher *nats.Publisher, chatroomRepo *repository.ChatroomRepository, logger *log.Logger) *Hub {
	return &Hub{
		clients:      make(map[uuid.UUID]map[*Client]bool),
		chatrooms:    make(map[uuid.UUID]map[*Client]bool),
		register:     make(chan *Client),
		unregister:   make(chan *Client),
		subscribe:    make(chan *SubscribeRequest),
		unsubscribe:  make(chan *UnsubscribeRequest),
		typing:       make(chan *TypingRequest),
		natsClient:   natsClient,
		publisher:    publisher,
		chatroomRepo: chatroomRepo,
		logger:       logger,
		done:         make(chan struct{}),
	}
}

// Run starts the hub's main loop
func (h *Hub) Run() {
	// Create NATS subscriber for receiving messages
	h.natsSubscriber = nats.NewSubscriber(h.natsClient, h.logger)

	for {
		select {
		case client := <-h.register:
			h.registerClient(client)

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

// Stop gracefully shuts down the hub
func (h *Hub) Stop() {
	close(h.done)
}

// Register adds a client to the hub
func (h *Hub) Register(client *Client) {
	h.register <- client
}

// registerClient adds a client to the registry
func (h *Hub) registerClient(client *Client) {
	h.mu.Lock()
	defer h.mu.Unlock()

	if h.clients[client.userID] == nil {
		h.clients[client.userID] = make(map[*Client]bool)
	}
	h.clients[client.userID][client] = true

	h.logger.Printf("client registered: user=%s", client.userID)
}

// unregisterClient removes a client from the registry
func (h *Hub) unregisterClient(client *Client) {
	h.mu.Lock()
	if clients, ok := h.clients[client.userID]; ok {
		if _, exists := clients[client]; exists {
			delete(clients, client)
			close(client.send)
			if len(clients) == 0 {
				delete(h.clients, client.userID)
			}
		}
	}
	h.mu.Unlock()

	// Remove from all chatroom subscriptions
	h.chatroomMu.Lock()
	for chatroomID := range client.subscriptions {
		if clients, ok := h.chatrooms[chatroomID]; ok {
			delete(clients, client)
			if len(clients) == 0 {
				delete(h.chatrooms, chatroomID)
			}
		}
	}
	h.chatroomMu.Unlock()

	h.logger.Printf("client unregistered: user=%s", client.userID)
}

// handleSubscribe processes a subscription request
func (h *Hub) handleSubscribe(req *SubscribeRequest) {
	client := req.client
	chatroomID := req.chatroomID

	// Check if user is a member of the chatroom
	_, err := h.chatroomRepo.GetMember(context.Background(), chatroomID, client.userID)
	if err != nil {
		client.Send(NewErrorMessage("not_member", "you are not a member of this chatroom"))
		return
	}

	// Add to chatroom subscriptions
	h.chatroomMu.Lock()
	if h.chatrooms[chatroomID] == nil {
		h.chatrooms[chatroomID] = make(map[*Client]bool)

		// First subscriber - set up NATS subscription
		err := h.natsSubscriber.SubscribeToChatroom(chatroomID, func(event *nats.Event) {
			h.broadcastToChatroom(chatroomID, event)
		})
		if err != nil {
			h.logger.Printf("failed to subscribe to NATS for chatroom %s: %v", chatroomID, err)
		}
	}
	h.chatrooms[chatroomID][client] = true
	h.chatroomMu.Unlock()

	client.Subscribe(chatroomID)
	client.Send(NewSubscribedMessage(chatroomID))

	h.logger.Printf("client subscribed: user=%s, chatroom=%s", client.userID, chatroomID)
}

// handleUnsubscribe processes an unsubscription request
func (h *Hub) handleUnsubscribe(req *UnsubscribeRequest) {
	client := req.client
	chatroomID := req.chatroomID

	h.chatroomMu.Lock()
	if clients, ok := h.chatrooms[chatroomID]; ok {
		delete(clients, client)
		if len(clients) == 0 {
			delete(h.chatrooms, chatroomID)
			// Last subscriber - remove NATS subscription
			h.natsSubscriber.UnsubscribeFromChatroom(chatroomID)
		}
	}
	h.chatroomMu.Unlock()

	client.Unsubscribe(chatroomID)
	client.Send(NewUnsubscribedMessage(chatroomID))

	h.logger.Printf("client unsubscribed: user=%s, chatroom=%s", client.userID, chatroomID)
}

// handleTyping processes a typing indicator
func (h *Hub) handleTyping(req *TypingRequest) {
	client := req.client
	chatroomID := req.chatroomID

	// Check if subscribed
	if !client.IsSubscribed(chatroomID) {
		client.Send(NewErrorMessage("not_subscribed", "not subscribed to this chatroom"))
		return
	}

	// Publish typing event to NATS
	if h.publisher != nil {
		h.publisher.PublishTyping(chatroomID, client.userID)
	}
}

// broadcastToChatroom sends a NATS event to all clients subscribed to a chatroom
func (h *Hub) broadcastToChatroom(chatroomID uuid.UUID, event *nats.Event) {
	h.chatroomMu.RLock()
	clients := h.chatrooms[chatroomID]
	h.chatroomMu.RUnlock()

	if len(clients) == 0 {
		return
	}

	// Convert NATS event to server message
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
		select {
		case client.send <- data:
		default:
			// Client buffer full, skip
			h.logger.Printf("client %s buffer full, skipping message", client.userID)
		}
	}
}

// BroadcastToUser sends a message to all connections of a specific user
func (h *Hub) BroadcastToUser(userID uuid.UUID, msg *ServerMessage) {
	h.mu.RLock()
	clients := h.clients[userID]
	h.mu.RUnlock()

	for client := range clients {
		client.Send(msg)
	}
}

// GetOnlineUsers returns a list of online user IDs
func (h *Hub) GetOnlineUsers() []uuid.UUID {
	h.mu.RLock()
	defer h.mu.RUnlock()

	users := make([]uuid.UUID, 0, len(h.clients))
	for userID := range h.clients {
		users = append(users, userID)
	}
	return users
}

// IsUserOnline checks if a user has any active connections
func (h *Hub) IsUserOnline(userID uuid.UUID) bool {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return len(h.clients[userID]) > 0
}

// GetChatroomSubscriberCount returns the number of clients subscribed to a chatroom
func (h *Hub) GetChatroomSubscriberCount(chatroomID uuid.UUID) int {
	h.chatroomMu.RLock()
	defer h.chatroomMu.RUnlock()
	return len(h.chatrooms[chatroomID])
}

// shutdown cleans up all connections
func (h *Hub) shutdown() {
	h.mu.Lock()
	for _, clients := range h.clients {
		for client := range clients {
			close(client.send)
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
