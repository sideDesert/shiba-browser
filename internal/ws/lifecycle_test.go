package ws

import (
	"errors"
	"io"
	"log"
	"testing"
	"time"

	"github.com/google/uuid"
	"shiba/internal/nats"
)

type testTopics struct {
	attempts, releases int
	fail               bool
}

func (s *testTopics) SubscribeToChatroom(uuid.UUID, func(*nats.Event)) error {
	s.attempts++
	if s.fail {
		return errors.New("offline")
	}
	return nil
}
func (s *testTopics) UnsubscribeFromChatroom(uuid.UUID) error { s.releases++; return nil }
func (s *testTopics) UnsubscribeAll()                         {}

func TestRoomSubscriptionLifecycle(t *testing.T) {
	h := NewHub(nil, nil, nil, log.New(io.Discard, "", 0))
	topics := &testTopics{fail: true}
	h.natsSubscriber = topics
	a, b := mockClient(uuid.New()), mockClient(uuid.New())
	h.Register(a)
	h.Register(b)
	id := uuid.New()
	if h.attach(a, id) == nil || a.IsSubscribed(id) || h.GetChatroomSubscriberCount(id) != 0 {
		t.Fatal("failed subscription became visible")
	}
	topics.fail = false
	for _, c := range []*Client{a, a, b} {
		if err := h.attach(c, id); err != nil {
			t.Fatal(err)
		}
	}
	if topics.attempts != 2 || h.GetChatroomSubscriberCount(id) != 2 {
		t.Fatal("first member must retry and share one subscription")
	}
	h.detach(a, id)
	if topics.releases != 0 {
		t.Fatal("released room with active member")
	}
	h.unregisterClient(b)
	h.unregisterClient(b)
	if topics.releases != 1 || b.IsSubscribed(id) || h.GetChatroomSubscriberCount(id) != 0 {
		t.Fatal("last disconnect did not release room exactly once")
	}
	h.Register(b)
	if h.IsUserOnline(b.userID) {
		t.Fatal("closed client reactivated")
	}
}

func TestQueueOverflowAndShutdown(t *testing.T) {
	logger := log.New(io.Discard, "", 0)
	h := NewHub(nil, nil, nil, logger)
	c := NewClient(h, nil, uuid.New(), logger)
	h.Register(c)
	for range cap(c.send) {
		c.Send(NewPongMessage())
	}
	c.enqueue(nil, dropOnOverflow)
	if !c.isOnline() {
		t.Fatal("best effort broadcast disconnected a slow client")
	}
	go h.Run()
	defer h.Stop()
	// A reply from inside the hub loop must not wait on that same loop.
	h.unsubscribe <- &UnsubscribeRequest{client: c, chatroomID: uuid.New()}
	// The next request can only be received after the overflow handler returns.
	select {
	case h.unregister <- mockClient(uuid.New()):
	case <-time.After(2 * time.Second):
		t.Fatal("overflow blocked the hub loop")
	}
	finished := make(chan struct{})
	go func() {
		for range c.send {
		}
		close(finished)
	}()
	select {
	case <-finished:
	case <-time.After(2 * time.Second):
		t.Fatal("hub stalled on full send queue")
	}
	c.Send(NewPongMessage())
	h.Stop()
	h.Stop()
	late := NewClient(h, nil, uuid.New(), logger)
	h.Register(late)
	if _, ok := <-late.send; ok {
		t.Fatal("accepted client after shutdown")
	}
	late.handleMessage(&ClientMessage{Type: ClientEventTyping, ChatroomID: uuid.New()})
	late.unregister()
}
