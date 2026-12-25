package nats

import (
	"encoding/json"
	"log"
	"os"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/nats-io/nats-server/v2/server"
	"github.com/nats-io/nats.go"

	"shiba/internal/models"
)

func startTestNATSServer(t *testing.T) (*server.Server, string) {
	t.Helper()

	opts := &server.Options{
		Host:   "127.0.0.1",
		Port:   -1, // random available port
		NoLog:  true,
		NoSigs: true,
	}

	ns, err := server.NewServer(opts)
	if err != nil {
		t.Fatalf("failed to create test NATS server: %v", err)
	}

	go ns.Start()

	if !ns.ReadyForConnections(5 * time.Second) {
		t.Fatal("NATS server not ready")
	}

	return ns, ns.ClientURL()
}

func TestNewClient(t *testing.T) {
	ns, url := startTestNATSServer(t)
	defer ns.Shutdown()

	logger := log.New(os.Stdout, "test: ", log.LstdFlags)

	client, err := NewClient(url, logger)
	if err != nil {
		t.Fatalf("failed to create client: %v", err)
	}
	defer client.Close()

	if !client.IsConnected() {
		t.Error("expected client to be connected")
	}
}

func TestNewClient_InvalidURL(t *testing.T) {
	logger := log.New(os.Stdout, "test: ", log.LstdFlags)

	_, err := NewClient("nats://invalid:9999", logger)
	if err == nil {
		t.Error("expected error for invalid URL")
	}
}

func TestClient_IsConnected(t *testing.T) {
	ns, url := startTestNATSServer(t)
	defer ns.Shutdown()

	logger := log.New(os.Stdout, "test: ", log.LstdFlags)

	client, err := NewClient(url, logger)
	if err != nil {
		t.Fatalf("failed to create client: %v", err)
	}

	if !client.IsConnected() {
		t.Error("expected client to be connected")
	}

	client.Close()

	if client.IsConnected() {
		t.Error("expected client to be disconnected after close")
	}
}

func TestClient_Conn(t *testing.T) {
	ns, url := startTestNATSServer(t)
	defer ns.Shutdown()

	logger := log.New(os.Stdout, "test: ", log.LstdFlags)

	client, err := NewClient(url, logger)
	if err != nil {
		t.Fatalf("failed to create client: %v", err)
	}
	defer client.Close()

	conn := client.Conn()
	if conn == nil {
		t.Error("expected non-nil connection")
	}
}

func TestPublisher_PublishNewMessage(t *testing.T) {
	ns, url := startTestNATSServer(t)
	defer ns.Shutdown()

	logger := log.New(os.Stdout, "test: ", log.LstdFlags)

	client, err := NewClient(url, logger)
	if err != nil {
		t.Fatalf("failed to create client: %v", err)
	}
	defer client.Close()

	publisher := NewPublisher(client, logger)

	chatroomID := uuid.New()
	message := &models.Message{
		ID:         uuid.New(),
		ChatroomID: chatroomID,
		UserID:     uuid.New(),
		Content:    "Hello, World!",
		CreatedAt:  time.Now(),
	}

	var received *Event
	var wg sync.WaitGroup
	wg.Add(1)

	subject := getChatroomSubject(chatroomID, SubjectMessages)
	_, err = client.conn.Subscribe(subject, func(msg *nats.Msg) {
		json.Unmarshal(msg.Data, &received)
		wg.Done()
	})
	if err != nil {
		t.Fatalf("failed to subscribe: %v", err)
	}

	publisher.PublishNewMessage(chatroomID, message)

	done := make(chan struct{})
	go func() {
		wg.Wait()
		close(done)
	}()

	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("timeout waiting for message")
	}

	if received == nil {
		t.Fatal("expected to receive event")
	}

	if received.Type != EventNewMessage {
		t.Errorf("expected type %s, got %s", EventNewMessage, received.Type)
	}
}

func TestPublisher_PublishMessageEdit(t *testing.T) {
	ns, url := startTestNATSServer(t)
	defer ns.Shutdown()

	logger := log.New(os.Stdout, "test: ", log.LstdFlags)

	client, err := NewClient(url, logger)
	if err != nil {
		t.Fatalf("failed to create client: %v", err)
	}
	defer client.Close()

	publisher := NewPublisher(client, logger)

	chatroomID := uuid.New()
	message := &models.Message{
		ID:         uuid.New(),
		ChatroomID: chatroomID,
		UserID:     uuid.New(),
		Content:    "Edited message",
		IsEdited:   true,
	}

	var received *Event
	var wg sync.WaitGroup
	wg.Add(1)

	subject := getChatroomSubject(chatroomID, SubjectMessages)
	_, err = client.conn.Subscribe(subject, func(msg *nats.Msg) {
		json.Unmarshal(msg.Data, &received)
		wg.Done()
	})
	if err != nil {
		t.Fatalf("failed to subscribe: %v", err)
	}

	publisher.PublishMessageEdit(chatroomID, message)

	done := make(chan struct{})
	go func() {
		wg.Wait()
		close(done)
	}()

	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("timeout waiting for message")
	}

	if received.Type != EventEditMessage {
		t.Errorf("expected type %s, got %s", EventEditMessage, received.Type)
	}
}

func TestPublisher_PublishMessageDelete(t *testing.T) {
	ns, url := startTestNATSServer(t)
	defer ns.Shutdown()

	logger := log.New(os.Stdout, "test: ", log.LstdFlags)

	client, err := NewClient(url, logger)
	if err != nil {
		t.Fatalf("failed to create client: %v", err)
	}
	defer client.Close()

	publisher := NewPublisher(client, logger)

	chatroomID := uuid.New()
	messageID := uuid.New()

	var received *Event
	var wg sync.WaitGroup
	wg.Add(1)

	subject := getChatroomSubject(chatroomID, SubjectMessages)
	_, err = client.conn.Subscribe(subject, func(msg *nats.Msg) {
		json.Unmarshal(msg.Data, &received)
		wg.Done()
	})
	if err != nil {
		t.Fatalf("failed to subscribe: %v", err)
	}

	publisher.PublishMessageDelete(chatroomID, messageID)

	done := make(chan struct{})
	go func() {
		wg.Wait()
		close(done)
	}()

	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("timeout waiting for message")
	}

	if received.Type != EventDeleteMessage {
		t.Errorf("expected type %s, got %s", EventDeleteMessage, received.Type)
	}
}

func TestPublisher_PublishTyping(t *testing.T) {
	ns, url := startTestNATSServer(t)
	defer ns.Shutdown()

	logger := log.New(os.Stdout, "test: ", log.LstdFlags)

	client, err := NewClient(url, logger)
	if err != nil {
		t.Fatalf("failed to create client: %v", err)
	}
	defer client.Close()

	publisher := NewPublisher(client, logger)

	chatroomID := uuid.New()
	userID := uuid.New()

	var received *Event
	var wg sync.WaitGroup
	wg.Add(1)

	subject := getChatroomSubject(chatroomID, SubjectTyping)
	_, err = client.conn.Subscribe(subject, func(msg *nats.Msg) {
		json.Unmarshal(msg.Data, &received)
		wg.Done()
	})
	if err != nil {
		t.Fatalf("failed to subscribe: %v", err)
	}

	publisher.PublishTyping(chatroomID, userID)

	done := make(chan struct{})
	go func() {
		wg.Wait()
		close(done)
	}()

	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("timeout waiting for message")
	}

	if received.Type != EventTyping {
		t.Errorf("expected type %s, got %s", EventTyping, received.Type)
	}
}

func TestPublisher_PublishReadReceipt(t *testing.T) {
	ns, url := startTestNATSServer(t)
	defer ns.Shutdown()

	logger := log.New(os.Stdout, "test: ", log.LstdFlags)

	client, err := NewClient(url, logger)
	if err != nil {
		t.Fatalf("failed to create client: %v", err)
	}
	defer client.Close()

	publisher := NewPublisher(client, logger)

	chatroomID := uuid.New()
	messageID := uuid.New()
	userID := uuid.New()

	var received *Event
	var wg sync.WaitGroup
	wg.Add(1)

	subject := getChatroomSubject(chatroomID, SubjectReadReceipts)
	_, err = client.conn.Subscribe(subject, func(msg *nats.Msg) {
		json.Unmarshal(msg.Data, &received)
		wg.Done()
	})
	if err != nil {
		t.Fatalf("failed to subscribe: %v", err)
	}

	publisher.PublishReadReceipt(chatroomID, messageID, userID)

	done := make(chan struct{})
	go func() {
		wg.Wait()
		close(done)
	}()

	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("timeout waiting for message")
	}

	if received.Type != EventReadReceipt {
		t.Errorf("expected type %s, got %s", EventReadReceipt, received.Type)
	}
}

func TestPublisher_PublishCallStarted(t *testing.T) {
	ns, url := startTestNATSServer(t)
	defer ns.Shutdown()

	logger := log.New(os.Stdout, "test: ", log.LstdFlags)

	client, err := NewClient(url, logger)
	if err != nil {
		t.Fatalf("failed to create client: %v", err)
	}
	defer client.Close()

	publisher := NewPublisher(client, logger)

	chatroomID := uuid.New()
	call := &models.Call{
		ID:          uuid.New(),
		ChatroomID:  chatroomID,
		LiveKitRoom: "test-room",
		StartedBy:   uuid.New(),
		IsActive:    true,
	}

	var received *Event
	var wg sync.WaitGroup
	wg.Add(1)

	subject := getChatroomSubject(chatroomID, SubjectCalls)
	_, err = client.conn.Subscribe(subject, func(msg *nats.Msg) {
		json.Unmarshal(msg.Data, &received)
		wg.Done()
	})
	if err != nil {
		t.Fatalf("failed to subscribe: %v", err)
	}

	publisher.PublishCallStarted(chatroomID, call)

	done := make(chan struct{})
	go func() {
		wg.Wait()
		close(done)
	}()

	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("timeout waiting for message")
	}

	if received.Type != EventCallStarted {
		t.Errorf("expected type %s, got %s", EventCallStarted, received.Type)
	}
}

func TestPublisher_PublishCallEnded(t *testing.T) {
	ns, url := startTestNATSServer(t)
	defer ns.Shutdown()

	logger := log.New(os.Stdout, "test: ", log.LstdFlags)

	client, err := NewClient(url, logger)
	if err != nil {
		t.Fatalf("failed to create client: %v", err)
	}
	defer client.Close()

	publisher := NewPublisher(client, logger)

	chatroomID := uuid.New()
	callID := uuid.New()

	var received *Event
	var wg sync.WaitGroup
	wg.Add(1)

	subject := getChatroomSubject(chatroomID, SubjectCalls)
	_, err = client.conn.Subscribe(subject, func(msg *nats.Msg) {
		json.Unmarshal(msg.Data, &received)
		wg.Done()
	})
	if err != nil {
		t.Fatalf("failed to subscribe: %v", err)
	}

	publisher.PublishCallEnded(chatroomID, callID)

	done := make(chan struct{})
	go func() {
		wg.Wait()
		close(done)
	}()

	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("timeout waiting for message")
	}

	if received.Type != EventCallEnded {
		t.Errorf("expected type %s, got %s", EventCallEnded, received.Type)
	}
}

func TestPublisher_PublishParticipantEvents(t *testing.T) {
	ns, url := startTestNATSServer(t)
	defer ns.Shutdown()

	logger := log.New(os.Stdout, "test: ", log.LstdFlags)

	client, err := NewClient(url, logger)
	if err != nil {
		t.Fatalf("failed to create client: %v", err)
	}
	defer client.Close()

	publisher := NewPublisher(client, logger)

	chatroomID := uuid.New()
	callID := uuid.New()
	userID := uuid.New()

	tests := []struct {
		name     string
		publish  func()
		expected string
	}{
		{
			name:     "participant joined",
			publish:  func() { publisher.PublishParticipantJoined(chatroomID, callID, userID) },
			expected: EventParticipantJoined,
		},
		{
			name:     "participant left",
			publish:  func() { publisher.PublishParticipantLeft(chatroomID, callID, userID) },
			expected: EventParticipantLeft,
		},
		{
			name:     "participant muted",
			publish:  func() { publisher.PublishParticipantMuted(chatroomID, callID, userID, true) },
			expected: EventParticipantMuted,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			var received *Event
			var wg sync.WaitGroup
			wg.Add(1)

			subject := getChatroomSubject(chatroomID, SubjectCalls)
			sub, err := client.conn.Subscribe(subject, func(msg *nats.Msg) {
				json.Unmarshal(msg.Data, &received)
				wg.Done()
			})
			if err != nil {
				t.Fatalf("failed to subscribe: %v", err)
			}
			defer sub.Unsubscribe()

			tt.publish()

			done := make(chan struct{})
			go func() {
				wg.Wait()
				close(done)
			}()

			select {
			case <-done:
			case <-time.After(2 * time.Second):
				t.Fatal("timeout waiting for message")
			}

			if received.Type != tt.expected {
				t.Errorf("expected type %s, got %s", tt.expected, received.Type)
			}
		})
	}
}

func TestPublisher_PublishBrowserEvents(t *testing.T) {
	ns, url := startTestNATSServer(t)
	defer ns.Shutdown()

	logger := log.New(os.Stdout, "test: ", log.LstdFlags)

	client, err := NewClient(url, logger)
	if err != nil {
		t.Fatalf("failed to create client: %v", err)
	}
	defer client.Close()

	publisher := NewPublisher(client, logger)

	chatroomID := uuid.New()
	callID := uuid.New()
	container := &models.BrowserContainer{
		CallID:  callID,
		PodName: "browser-123",
		Phase:   "Running",
	}

	tests := []struct {
		name     string
		publish  func()
		expected string
	}{
		{
			name:     "browser started",
			publish:  func() { publisher.PublishBrowserStarted(chatroomID, callID, container) },
			expected: EventBrowserStarted,
		},
		{
			name:     "browser stopped",
			publish:  func() { publisher.PublishBrowserStopped(chatroomID, callID) },
			expected: EventBrowserStopped,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			var received *Event
			var wg sync.WaitGroup
			wg.Add(1)

			subject := getChatroomSubject(chatroomID, SubjectBrowser)
			sub, err := client.conn.Subscribe(subject, func(msg *nats.Msg) {
				json.Unmarshal(msg.Data, &received)
				wg.Done()
			})
			if err != nil {
				t.Fatalf("failed to subscribe: %v", err)
			}
			defer sub.Unsubscribe()

			tt.publish()

			done := make(chan struct{})
			go func() {
				wg.Wait()
				close(done)
			}()

			select {
			case <-done:
			case <-time.After(2 * time.Second):
				t.Fatal("timeout waiting for message")
			}

			if received.Type != tt.expected {
				t.Errorf("expected type %s, got %s", tt.expected, received.Type)
			}
		})
	}
}

func TestPublisher_PublishChatroomEvents(t *testing.T) {
	ns, url := startTestNATSServer(t)
	defer ns.Shutdown()

	logger := log.New(os.Stdout, "test: ", log.LstdFlags)

	client, err := NewClient(url, logger)
	if err != nil {
		t.Fatalf("failed to create client: %v", err)
	}
	defer client.Close()

	publisher := NewPublisher(client, logger)

	chatroomID := uuid.New()
	oldMasterID := uuid.New()
	newMasterID := uuid.New()
	userID := uuid.New()

	tests := []struct {
		name     string
		publish  func()
		expected string
	}{
		{
			name:     "master transferred",
			publish:  func() { publisher.PublishMasterTransferred(chatroomID, oldMasterID, newMasterID) },
			expected: EventMasterTransferred,
		},
		{
			name:     "chatroom deleted",
			publish:  func() { publisher.PublishChatroomDeleted(chatroomID, "master left") },
			expected: EventChatroomDeleted,
		},
		{
			name:     "member left",
			publish:  func() { publisher.PublishMemberLeft(chatroomID, userID) },
			expected: EventMemberLeft,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			var received *Event
			var wg sync.WaitGroup
			wg.Add(1)

			subject := getChatroomSubject(chatroomID, SubjectMessages)
			sub, err := client.conn.Subscribe(subject, func(msg *nats.Msg) {
				json.Unmarshal(msg.Data, &received)
				wg.Done()
			})
			if err != nil {
				t.Fatalf("failed to subscribe: %v", err)
			}
			defer sub.Unsubscribe()

			tt.publish()

			done := make(chan struct{})
			go func() {
				wg.Wait()
				close(done)
			}()

			select {
			case <-done:
			case <-time.After(2 * time.Second):
				t.Fatal("timeout waiting for message")
			}

			if received.Type != tt.expected {
				t.Errorf("expected type %s, got %s", tt.expected, received.Type)
			}
		})
	}
}

func TestSubscriber_SubscribeToChatroom(t *testing.T) {
	ns, url := startTestNATSServer(t)
	defer ns.Shutdown()

	logger := log.New(os.Stdout, "test: ", log.LstdFlags)

	client, err := NewClient(url, logger)
	if err != nil {
		t.Fatalf("failed to create client: %v", err)
	}
	defer client.Close()

	subscriber := NewSubscriber(client, logger)
	publisher := NewPublisher(client, logger)

	chatroomID := uuid.New()

	var received []*Event
	var mu sync.Mutex
	var wg sync.WaitGroup
	wg.Add(6)

	err = subscriber.SubscribeToChatroom(chatroomID, func(event *Event) {
		mu.Lock()
		received = append(received, event)
		mu.Unlock()
		wg.Done()
	})
	if err != nil {
		t.Fatalf("failed to subscribe: %v", err)
	}

	message := &models.Message{ID: uuid.New(), Content: "test"}
	publisher.PublishNewMessage(chatroomID, message)
	publisher.PublishTyping(chatroomID, uuid.New())
	publisher.PublishParticipantJoined(chatroomID, uuid.New(), uuid.New())
	publisher.PublishBrowserStarted(chatroomID, uuid.New(), &models.BrowserContainer{})
	publisher.PublishScreeningChanged(chatroomID)
	publisher.PublishReadReceipt(chatroomID, uuid.New(), uuid.New())

	done := make(chan struct{})
	go func() {
		wg.Wait()
		close(done)
	}()

	select {
	case <-done:
	case <-time.After(5 * time.Second):
		t.Fatal("timeout waiting for messages")
	}

	mu.Lock()
	defer mu.Unlock()

	for _, kind := range []string{EventNewMessage, EventTyping, EventReadReceipt, EventParticipantJoined, EventBrowserStarted, EventScreeningChanged} {
		found := false
		for _, event := range received {
			if event.Type != kind {
				continue
			}
			found = true
			switch kind {
			case EventParticipantJoined, EventBrowserStarted, EventScreeningChanged:
				data, ok := event.Data.(map[string]uuid.UUID)
				if !ok || len(data) != 1 || data["chatroom_id"] != chatroomID {
					t.Errorf("unexpected %s payload: %v", kind, event.Data)
				}
			}
		}
		if !found {
			t.Errorf("missing %s", kind)
		}
	}
}

func TestSubscriber_UnsubscribeFromChatroom(t *testing.T) {
	ns, url := startTestNATSServer(t)
	defer ns.Shutdown()

	logger := log.New(os.Stdout, "test: ", log.LstdFlags)

	client, err := NewClient(url, logger)
	if err != nil {
		t.Fatalf("failed to create client: %v", err)
	}
	defer client.Close()

	subscriber := NewSubscriber(client, logger)

	chatroomID := uuid.New()

	err = subscriber.SubscribeToChatroom(chatroomID, func(event *Event) {})
	if err != nil {
		t.Fatalf("failed to subscribe: %v", err)
	}

	before := client.conn.NumSubscriptions()
	if before == 0 {
		t.Fatal("room has no subscriptions")
	}
	if err := subscriber.SubscribeToChatroom(chatroomID, func(event *Event) {}); err != nil {
		t.Fatal(err)
	}
	if got := client.conn.NumSubscriptions(); got != before {
		t.Fatalf("duplicate subscription changed topic count from %d to %d", before, got)
	}

	err = subscriber.UnsubscribeFromChatroom(chatroomID)
	if err != nil {
		t.Fatalf("failed to unsubscribe: %v", err)
	}

	if len(subscriber.subscriptions) != 0 {
		t.Errorf("expected 0 subscriptions after unsubscribe, got %d", len(subscriber.subscriptions))
	}
}

func TestSubscriber_UnsubscribeAll(t *testing.T) {
	ns, url := startTestNATSServer(t)
	defer ns.Shutdown()

	logger := log.New(os.Stdout, "test: ", log.LstdFlags)

	client, err := NewClient(url, logger)
	if err != nil {
		t.Fatalf("failed to create client: %v", err)
	}
	defer client.Close()

	subscriber := NewSubscriber(client, logger)

	for i := 0; i < 3; i++ {
		chatroomID := uuid.New()
		err = subscriber.SubscribeToChatroom(chatroomID, func(event *Event) {})
		if err != nil {
			t.Fatalf("failed to subscribe: %v", err)
		}
	}

	if len(subscriber.subscriptions) == 0 {
		t.Error("expected subscriptions after subscribing")
	}

	subscriber.UnsubscribeAll()

	if subscriber.subscriptions != nil && len(subscriber.subscriptions) != 0 {
		t.Errorf("expected nil or empty subscriptions, got %d", len(subscriber.subscriptions))
	}
}

func TestGetChatroomSubject(t *testing.T) {
	chatroomID := uuid.MustParse("12345678-1234-1234-1234-123456789012")

	tests := []struct {
		suffix   string
		expected string
	}{
		{SubjectMessages, "chatroom.12345678-1234-1234-1234-123456789012.messages"},
		{SubjectTyping, "chatroom.12345678-1234-1234-1234-123456789012.typing"},
		{SubjectReadReceipts, "chatroom.12345678-1234-1234-1234-123456789012.read"},
		{SubjectCalls, "chatroom.12345678-1234-1234-1234-123456789012.calls"},
		{SubjectBrowser, "chatroom.12345678-1234-1234-1234-123456789012.browser"},
	}

	for _, tt := range tests {
		t.Run(tt.suffix, func(t *testing.T) {
			got := getChatroomSubject(chatroomID, tt.suffix)
			if got != tt.expected {
				t.Errorf("expected %s, got %s", tt.expected, got)
			}
		})
	}
}
