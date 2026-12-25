package push

import (
	"context"
	"io"
	"log"
	"net/http"
	"sync/atomic"
	"testing"
	"time"

	webpush "github.com/SherClockHolmes/webpush-go"
	"github.com/google/uuid"
	"shiba/internal/repository"
	"shiba/internal/testutil"
)

type provider func(*http.Request) (*http.Response, error)

func (f provider) Do(r *http.Request) (*http.Response, error) { return f(r) }

func TestWebPush(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	private, public, err := webpush.GenerateVAPIDKeys()
	if err != nil {
		t.Fatal(err)
	}
	sender, err := New(pool, private, "admin@example.org")
	if err != nil || sender.PublicKey() != public {
		t.Fatal("VAPID configuration", err)
	}
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	alice := testutil.CreateTestUser(t, pool, uuid.NewString()).ID
	bob := testutil.CreateTestUser(t, pool, uuid.NewString()).ID
	endpoint := "https://fcm.googleapis.com/fcm/send/" + uuid.NewString()
	var device uuid.UUID
	err = pool.QueryRow(ctx, "INSERT INTO push_subscriptions(user_id,endpoint,p256dh,auth) VALUES($1,$2,$3,$4) RETURNING id", bob, endpoint, public, "AAAAAAAAAAAAAAAAAAAAAA").Scan(&device)
	if err != nil {
		t.Fatal(err)
	}
	friends := repository.NewFriendshipRepository(pool)
	req, err := friends.CreateFriendRequest(ctx, alice, bob)
	if err != nil {
		t.Fatal(err)
	}
	if err = friends.AcceptFriendRequest(ctx, req.ID, bob); err != nil {
		t.Fatal(err)
	}
	dm := repository.NewDirectMessageRepository(pool)
	msg, err := dm.Send(ctx, alice, bob, "seen")
	if err != nil {
		t.Fatal(err)
	}
	store := repository.Notifications{Pool: pool}
	if err = store.Read(ctx, bob, "direct", msg.ID); err != nil {
		t.Fatal(err)
	}
	if _, err = dm.Send(ctx, alice, bob, "unread"); err != nil {
		t.Fatal(err)
	}
	room := testutil.CreateTestChatroom(t, pool, bob, "Test")
	if _, err = pool.Exec(ctx, "INSERT INTO chat_messages(chatroom_id,user_id,content) VALUES($1,$2,'hello'),($1,$3,'self')", room.ID, alice, bob); err != nil {
		t.Fatal(err)
	}
	count := func() int {
		var n int
		if err := pool.QueryRow(ctx, "SELECT count(*) FROM push_outbox WHERE subscription_id=$1", device).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	if n := count(); n != 4 {
		t.Fatalf("queued %d", n)
	}
	var calls atomic.Int32
	sender.options.HTTPClient = provider(func(r *http.Request) (*http.Response, error) {
		if r.URL.String() != endpoint || r.Header.Get("Authorization") == "" || r.Header.Get("Content-Encoding") != "aes128gcm" {
			t.Error("invalid push request")
		}
		status := 201
		if calls.Add(1) == 3 {
			status = 410
		}
		return &http.Response{StatusCode: status, Body: http.NoBody}, nil
	})
	done := make(chan struct{})
	go func() { defer close(done); sender.Run(ctx, log.New(io.Discard, "", 0)) }()
	defer func() { cancel(); <-done }()
	wait := func() {
		deadline := time.Now().Add(4 * time.Second)
		for count() != 0 {
			if time.Now().After(deadline) {
				t.Fatal("queue did not drain")
			}
			time.Sleep(20 * time.Millisecond)
		}
	}
	wait()
	if calls.Load() != 2 {
		t.Fatalf("sent %d, want only unread DM and group", calls.Load())
	}
	if _, err = dm.Send(ctx, alice, bob, "expired subscription"); err != nil {
		t.Fatal(err)
	}
	wait()
	var exists bool
	if err = pool.QueryRow(ctx, "SELECT EXISTS(SELECT FROM push_subscriptions WHERE id=$1)", device).Scan(&exists); err != nil || exists {
		t.Fatal("expired subscription retained", err)
	}
}
