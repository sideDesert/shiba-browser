package handler

import (
	"log"
	"net/http"

	"github.com/google/uuid"
	"github.com/gorilla/websocket"

	"shiba/internal/middleware"
	"shiba/internal/ws"
)

var upgrader = websocket.Upgrader{
	ReadBufferSize:  1024,
	WriteBufferSize: 1024,
	CheckOrigin: func(r *http.Request) bool {
		// In production, implement proper origin checking
		return true
	},
}

// WSHandler handles WebSocket connections
type WSHandler struct {
	hub    *ws.Hub
	logger *log.Logger
}

// NewWSHandler creates a new WebSocket handler
func NewWSHandler(hub *ws.Hub, logger *log.Logger) *WSHandler {
	return &WSHandler{
		hub:    hub,
		logger: logger,
	}
}

// ServeWS handles WebSocket upgrade requests
func (h *WSHandler) ServeWS(w http.ResponseWriter, r *http.Request) {
	// Get user ID from auth middleware
	userIDStr, ok := middleware.GetUserID(r.Context())
	if !ok {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}

	userID, err := uuid.Parse(userIDStr)
	if err != nil {
		http.Error(w, "invalid user ID", http.StatusBadRequest)
		return
	}

	// Upgrade to WebSocket
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		h.logger.Printf("websocket upgrade failed: %v", err)
		return
	}

	// Create client and register with hub
	client := ws.NewClient(h.hub, conn, userID, h.logger)
	h.hub.Register(client)

	// Start read/write pumps
	go client.WritePump()
	go client.ReadPump()
}
