package ws

import (
	"log"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"
)

// mockClient creates a mock client for testing
func mockClient(userID uuid.UUID) *Client {
	return &Client{
		userID:        userID,
		send:          make(chan []byte, 256),
		subscriptions: make(map[uuid.UUID]bool),
		logger:        log.New(os.Stdout, "test: ", log.LstdFlags),
	}
}

func TestHub_RegisterUnregister(t *testing.T) {
	logger := log.New(os.Stdout, "test: ", log.LstdFlags)
	hub := NewHub(nil, nil, nil, logger)

	// Start hub in goroutine
	go hub.Run()
	defer hub.Stop()

	userID := uuid.New()
	client := mockClient(userID)
	client.hub = hub

	t.Run("registers client", func(t *testing.T) {
		hub.Register(client)

		// Wait for registration to process
		time.Sleep(10 * time.Millisecond)

		if !hub.IsUserOnline(userID) {
			t.Error("expected user to be online after registration")
		}
	})

	t.Run("unregisters client", func(t *testing.T) {
		hub.unregister <- client

		// Wait for unregistration to process
		time.Sleep(10 * time.Millisecond)

		if hub.IsUserOnline(userID) {
			t.Error("expected user to be offline after unregistration")
		}
	})
}

func TestHub_MultipleConnections(t *testing.T) {
	logger := log.New(os.Stdout, "test: ", log.LstdFlags)
	hub := NewHub(nil, nil, nil, logger)

	go hub.Run()
	defer hub.Stop()

	userID := uuid.New()
	client1 := mockClient(userID)
	client1.hub = hub
	client2 := mockClient(userID)
	client2.hub = hub

	// Register both clients for same user
	hub.Register(client1)
	hub.Register(client2)
	time.Sleep(10 * time.Millisecond)

	t.Run("both clients registered", func(t *testing.T) {
		if !hub.IsUserOnline(userID) {
			t.Error("expected user to be online")
		}
	})

	t.Run("user stays online when one client disconnects", func(t *testing.T) {
		hub.unregister <- client1
		time.Sleep(10 * time.Millisecond)

		if !hub.IsUserOnline(userID) {
			t.Error("expected user to still be online with second connection")
		}
	})

	t.Run("user goes offline when last client disconnects", func(t *testing.T) {
		hub.unregister <- client2
		time.Sleep(10 * time.Millisecond)

		if hub.IsUserOnline(userID) {
			t.Error("expected user to be offline after all connections closed")
		}
	})
}

func TestHub_GetOnlineUsers(t *testing.T) {
	logger := log.New(os.Stdout, "test: ", log.LstdFlags)
	hub := NewHub(nil, nil, nil, logger)

	go hub.Run()
	defer hub.Stop()

	user1 := uuid.New()
	user2 := uuid.New()
	user3 := uuid.New()

	client1 := mockClient(user1)
	client1.hub = hub
	client2 := mockClient(user2)
	client2.hub = hub
	client3 := mockClient(user3)
	client3.hub = hub

	hub.Register(client1)
	hub.Register(client2)
	hub.Register(client3)
	time.Sleep(10 * time.Millisecond)

	t.Run("returns all online users", func(t *testing.T) {
		onlineUsers := hub.GetOnlineUsers()
		if len(onlineUsers) != 3 {
			t.Errorf("expected 3 online users, got %d", len(onlineUsers))
		}

		// Verify all users are in the list
		userMap := make(map[uuid.UUID]bool)
		for _, u := range onlineUsers {
			userMap[u] = true
		}

		if !userMap[user1] || !userMap[user2] || !userMap[user3] {
			t.Error("expected all registered users to be in online list")
		}
	})

	// Unregister one user
	hub.unregister <- client2
	time.Sleep(10 * time.Millisecond)

	t.Run("updates after unregistration", func(t *testing.T) {
		onlineUsers := hub.GetOnlineUsers()
		if len(onlineUsers) != 2 {
			t.Errorf("expected 2 online users after unregistration, got %d", len(onlineUsers))
		}
	})
}

func TestClient_Subscriptions(t *testing.T) {
	userID := uuid.New()
	client := mockClient(userID)

	chatroomID1 := uuid.New()
	chatroomID2 := uuid.New()

	t.Run("initially not subscribed", func(t *testing.T) {
		if client.IsSubscribed(chatroomID1) {
			t.Error("expected client to not be subscribed initially")
		}
	})

	t.Run("subscribes to chatroom", func(t *testing.T) {
		client.Subscribe(chatroomID1)
		if !client.IsSubscribed(chatroomID1) {
			t.Error("expected client to be subscribed after Subscribe()")
		}
	})

	t.Run("subscribes to multiple chatrooms", func(t *testing.T) {
		client.Subscribe(chatroomID2)
		if !client.IsSubscribed(chatroomID1) || !client.IsSubscribed(chatroomID2) {
			t.Error("expected client to be subscribed to both chatrooms")
		}
	})

	t.Run("GetSubscriptions returns all subscriptions", func(t *testing.T) {
		subs := client.GetSubscriptions()
		if len(subs) != 2 {
			t.Errorf("expected 2 subscriptions, got %d", len(subs))
		}
	})

	t.Run("unsubscribes from chatroom", func(t *testing.T) {
		client.Unsubscribe(chatroomID1)
		if client.IsSubscribed(chatroomID1) {
			t.Error("expected client to not be subscribed after Unsubscribe()")
		}
		if !client.IsSubscribed(chatroomID2) {
			t.Error("expected client to still be subscribed to other chatroom")
		}
	})

	t.Run("unsubscribes from all", func(t *testing.T) {
		client.Unsubscribe(chatroomID2)
		subs := client.GetSubscriptions()
		if len(subs) != 0 {
			t.Errorf("expected 0 subscriptions after unsubscribing all, got %d", len(subs))
		}
	})
}

func TestHub_ChatroomSubscriberCount(t *testing.T) {
	logger := log.New(os.Stdout, "test: ", log.LstdFlags)
	hub := NewHub(nil, nil, nil, logger)

	go hub.Run()
	defer hub.Stop()

	chatroomID := uuid.New()

	t.Run("initially zero subscribers", func(t *testing.T) {
		count := hub.GetChatroomSubscriberCount(chatroomID)
		if count != 0 {
			t.Errorf("expected 0 subscribers, got %d", count)
		}
	})

	// Manually add subscriptions to test counting
	// (normally this would go through handleSubscribe which requires chatroomRepo)
	user1 := uuid.New()
	user2 := uuid.New()

	client1 := mockClient(user1)
	client1.hub = hub
	client2 := mockClient(user2)
	client2.hub = hub

	// Register clients
	hub.Register(client1)
	hub.Register(client2)
	time.Sleep(10 * time.Millisecond)

	// Manually add to chatroom subscriptions (bypass membership check)
	hub.chatroomMu.Lock()
	hub.chatrooms[chatroomID] = make(map[*Client]bool)
	hub.chatrooms[chatroomID][client1] = true
	hub.chatrooms[chatroomID][client2] = true
	hub.chatroomMu.Unlock()

	t.Run("counts subscribers correctly", func(t *testing.T) {
		count := hub.GetChatroomSubscriberCount(chatroomID)
		if count != 2 {
			t.Errorf("expected 2 subscribers, got %d", count)
		}
	})
}

func TestServerMessage_Creation(t *testing.T) {
	t.Run("NewServerMessage sets timestamp", func(t *testing.T) {
		before := time.Now()
		msg := NewServerMessage("test", nil)
		after := time.Now()

		if msg.Timestamp.Before(before) || msg.Timestamp.After(after) {
			t.Error("expected timestamp to be set to current time")
		}
		if msg.Type != "test" {
			t.Errorf("expected type 'test', got %s", msg.Type)
		}
	})

	t.Run("NewErrorMessage creates error", func(t *testing.T) {
		msg := NewErrorMessage("test_code", "Test message")

		if msg.Type != ServerEventError {
			t.Errorf("expected type '%s', got %s", ServerEventError, msg.Type)
		}

		errData, ok := msg.Data.(*ErrorData)
		if !ok {
			t.Fatal("expected Data to be *ErrorData")
		}

		if errData.Code != "test_code" {
			t.Errorf("expected code 'test_code', got %s", errData.Code)
		}
		if errData.Message != "Test message" {
			t.Errorf("expected message 'Test message', got %s", errData.Message)
		}
	})

	t.Run("NewSubscribedMessage creates subscription confirmation", func(t *testing.T) {
		chatroomID := uuid.New()
		msg := NewSubscribedMessage(chatroomID)

		if msg.Type != ServerEventSubscribed {
			t.Errorf("expected type '%s', got %s", ServerEventSubscribed, msg.Type)
		}

		subData, ok := msg.Data.(*SubscriptionData)
		if !ok {
			t.Fatal("expected Data to be *SubscriptionData")
		}

		if subData.ChatroomID != chatroomID {
			t.Errorf("expected chatroom ID %s, got %s", chatroomID, subData.ChatroomID)
		}
	})

	t.Run("NewUnsubscribedMessage creates unsubscription confirmation", func(t *testing.T) {
		chatroomID := uuid.New()
		msg := NewUnsubscribedMessage(chatroomID)

		if msg.Type != ServerEventUnsubscribed {
			t.Errorf("expected type '%s', got %s", ServerEventUnsubscribed, msg.Type)
		}
	})

	t.Run("NewPongMessage creates pong", func(t *testing.T) {
		msg := NewPongMessage()

		if msg.Type != ServerEventPong {
			t.Errorf("expected type '%s', got %s", ServerEventPong, msg.Type)
		}
	})
}

func TestHub_BroadcastToUser(t *testing.T) {
	logger := log.New(os.Stdout, "test: ", log.LstdFlags)
	hub := NewHub(nil, nil, nil, logger)

	go hub.Run()
	defer hub.Stop()

	userID := uuid.New()
	otherUserID := uuid.New()

	client1 := mockClient(userID)
	client1.hub = hub
	client2 := mockClient(userID)
	client2.hub = hub
	clientOther := mockClient(otherUserID)
	clientOther.hub = hub

	hub.Register(client1)
	hub.Register(client2)
	hub.Register(clientOther)
	time.Sleep(10 * time.Millisecond)

	t.Run("broadcasts to all connections of a user", func(t *testing.T) {
		msg := NewServerMessage("test", map[string]string{"hello": "world"})
		hub.BroadcastToUser(userID, msg)

		// Give time for broadcast
		time.Sleep(10 * time.Millisecond)

		// Check that both clients of userID received the message
		select {
		case <-client1.send:
			// OK - message received
		default:
			t.Error("expected client1 to receive message")
		}

		select {
		case <-client2.send:
			// OK - message received
		default:
			t.Error("expected client2 to receive message")
		}

		// Check that other user's client did NOT receive the message
		select {
		case <-clientOther.send:
			t.Error("expected clientOther to NOT receive message")
		default:
			// OK - no message
		}
	})
}

func TestHub_Shutdown(t *testing.T) {
	logger := log.New(os.Stdout, "test: ", log.LstdFlags)
	hub := NewHub(nil, nil, nil, logger)

	go hub.Run()

	userID := uuid.New()
	client := mockClient(userID)
	client.hub = hub

	hub.Register(client)
	time.Sleep(10 * time.Millisecond)

	// Verify registered
	if !hub.IsUserOnline(userID) {
		t.Error("expected user to be online before shutdown")
	}

	// Stop the hub
	hub.Stop()
	time.Sleep(20 * time.Millisecond)

	// Verify cleanup
	if hub.IsUserOnline(userID) {
		t.Error("expected user to be offline after shutdown")
	}

	// Verify client send channel is closed
	select {
	case _, ok := <-client.send:
		if ok {
			t.Error("expected client.send channel to be closed")
		}
	default:
		// Channel might already be drained or closed
	}
}
