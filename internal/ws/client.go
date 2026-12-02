package ws

import (
	"encoding/json"
	"log"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/gorilla/websocket"
)

const (
	writeWait      = 10 * time.Second
	pongWait       = 60 * time.Second
	pingPeriod     = (pongWait * 9) / 10
	maxMessageSize = 4096
)

type Client struct {
	hub           *Hub
	conn          *websocket.Conn
	userID        uuid.UUID
	send          chan []byte
	logger        *log.Logger
	subscriptions map[uuid.UUID]bool
	subMu         sync.RWMutex
}

func NewClient(hub *Hub, conn *websocket.Conn, userID uuid.UUID, logger *log.Logger) *Client {
	return &Client{
		hub:           hub,
		conn:          conn,
		userID:        userID,
		send:          make(chan []byte, 256),
		logger:        logger,
		subscriptions: make(map[uuid.UUID]bool),
	}
}

func (c *Client) UserID() uuid.UUID {
	return c.userID
}

func (c *Client) IsSubscribed(chatroomID uuid.UUID) bool {
	c.subMu.RLock()
	defer c.subMu.RUnlock()
	return c.subscriptions[chatroomID]
}

func (c *Client) Subscribe(chatroomID uuid.UUID) {
	c.subMu.Lock()
	c.subscriptions[chatroomID] = true
	c.subMu.Unlock()
}

func (c *Client) Unsubscribe(chatroomID uuid.UUID) {
	c.subMu.Lock()
	delete(c.subscriptions, chatroomID)
	c.subMu.Unlock()
}

func (c *Client) GetSubscriptions() []uuid.UUID {
	c.subMu.RLock()
	defer c.subMu.RUnlock()

	subs := make([]uuid.UUID, 0, len(c.subscriptions))
	for id := range c.subscriptions {
		subs = append(subs, id)
	}
	return subs
}

func (c *Client) Send(msg *ServerMessage) {
	data, err := json.Marshal(msg)
	if err != nil {
		c.logger.Printf("failed to marshal message: %v", err)
		return
	}

	select {
	case c.send <- data:
	default:
		// Buffer full, close connection
		c.logger.Printf("client %s send buffer full, closing", c.userID)
		c.hub.unregister <- c
	}
}

func (c *Client) ReadPump() {
	defer func() {
		c.hub.unregister <- c
		c.conn.Close()
	}()

	c.conn.SetReadLimit(maxMessageSize)
	c.conn.SetReadDeadline(time.Now().Add(pongWait))
	c.conn.SetPongHandler(func(string) error {
		c.conn.SetReadDeadline(time.Now().Add(pongWait))
		return nil
	})

	for {
		_, message, err := c.conn.ReadMessage()
		if err != nil {
			if websocket.IsUnexpectedCloseError(err, websocket.CloseGoingAway, websocket.CloseAbnormalClosure) {
				c.logger.Printf("websocket error: %v", err)
			}
			break
		}

		var clientMsg ClientMessage
		if err := json.Unmarshal(message, &clientMsg); err != nil {
			c.Send(NewErrorMessage("invalid_message", "invalid JSON format"))
			continue
		}

		c.handleMessage(&clientMsg)
	}
}

func (c *Client) handleMessage(msg *ClientMessage) {
	switch msg.Type {
	case ClientEventSubscribe:
		if msg.ChatroomID == uuid.Nil {
			c.Send(NewErrorMessage("invalid_chatroom", "chatroom_id is required"))
			return
		}
		c.hub.subscribe <- &SubscribeRequest{
			client:     c,
			chatroomID: msg.ChatroomID,
		}

	case ClientEventUnsubscribe:
		if msg.ChatroomID == uuid.Nil {
			c.Send(NewErrorMessage("invalid_chatroom", "chatroom_id is required"))
			return
		}
		c.hub.unsubscribe <- &UnsubscribeRequest{
			client:     c,
			chatroomID: msg.ChatroomID,
		}

	case ClientEventTyping:
		if msg.ChatroomID == uuid.Nil {
			c.Send(NewErrorMessage("invalid_chatroom", "chatroom_id is required"))
			return
		}
		c.hub.typing <- &TypingRequest{
			client:     c,
			chatroomID: msg.ChatroomID,
		}

	case ClientEventPing:
		c.Send(NewPongMessage())

	default:
		c.Send(NewErrorMessage("unknown_type", "unknown message type"))
	}
}

func (c *Client) WritePump() {
	ticker := time.NewTicker(pingPeriod)
	defer func() {
		ticker.Stop()
		c.conn.Close()
	}()

	for {
		select {
		case message, ok := <-c.send:
			c.conn.SetWriteDeadline(time.Now().Add(writeWait))
			if !ok {
				// Hub closed the channel
				c.conn.WriteMessage(websocket.CloseMessage, []byte{})
				return
			}

			w, err := c.conn.NextWriter(websocket.TextMessage)
			if err != nil {
				return
			}
			w.Write(message)

			// Add queued messages to the current WebSocket message
			n := len(c.send)
			for i := 0; i < n; i++ {
				w.Write([]byte{'\n'})
				w.Write(<-c.send)
			}

			if err := w.Close(); err != nil {
				return
			}

		case <-ticker.C:
			c.conn.SetWriteDeadline(time.Now().Add(writeWait))
			if err := c.conn.WriteMessage(websocket.PingMessage, nil); err != nil {
				return
			}
		}
	}
}
