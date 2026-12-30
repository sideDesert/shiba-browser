package ws

import (
	"encoding/json"
	"errors"
	"io"
	"log"
	"testing"
	"testing/synctest"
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
	h.unsubscribe <- roomRequest{client: c, chatroomID: uuid.New()}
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

func TestRoomDispatch(t *testing.T) {
	for _, event := range []string{ClientEventSubscribe, ClientEventUnsubscribe, ClientEventTyping} {
		t.Run(event, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				logger := log.New(io.Discard, "", 0)
				h := NewHub(nil, nil, nil, logger)
				defer h.Stop()
				c := NewClient(h, nil, uuid.New(), logger)
				h.Register(c)
				if h.subscribe == h.unsubscribe || h.subscribe == h.typing || h.unsubscribe == h.typing {
					t.Fatal("room events must use distinct channels")
				}
				queue := map[string]chan roomRequest{
					ClientEventSubscribe:   h.subscribe,
					ClientEventUnsubscribe: h.unsubscribe,
					ClientEventTyping:      h.typing,
				}[event]
				msg := ClientMessage{Type: event, ChatroomID: uuid.New()}
				dispatch := func() <-chan struct{} {
					done := make(chan struct{})
					go func() {
						c.handleMessage(&msg)
						close(done)
					}()
					synctest.Wait()
					select {
					case <-done:
						t.Fatal("dispatch returned before the hub received the request")
					default:
					}
					return done
				}

				done := dispatch()
				select {
				case req := <-queue:
					if req.client != c || req.chatroomID != msg.ChatroomID {
						t.Fatal("dispatch lost the sender or room")
					}
				default:
					t.Fatal("missing request on expected channel")
				}
				<-done
				blocked := dispatch()
				h.Stop()
				<-blocked
				c.handleMessage(&msg)
			})
		})
	}
}

func TestRoomDispatchLocalReplies(t *testing.T) {
	c := mockClient(uuid.New())
	c.activate()
	missing := ErrorData{Code: "invalid_chatroom", Message: "chatroom_id is required"}
	for _, check := range []struct {
		event, reply string
		data         ErrorData
	}{
		{ClientEventSubscribe, ServerEventError, missing},
		{ClientEventUnsubscribe, ServerEventError, missing},
		{ClientEventTyping, ServerEventError, missing},
		{"unknown", ServerEventError, ErrorData{Code: "unknown_type", Message: "unknown message type"}},
		{ClientEventPing, ServerEventPong, ErrorData{}},
	} {
		c.handleMessage(&ClientMessage{Type: check.event})
		var reply struct {
			Type string
			Data ErrorData
		}
		select {
		case raw := <-c.send:
			if err := json.Unmarshal(raw, &reply); err != nil || reply.Type != check.reply || reply.Data != check.data {
				t.Errorf("unexpected response for %s: %s", check.event, raw)
			}
		default:
			t.Errorf("missing local reply for %s", check.event)
		}
	}
}
