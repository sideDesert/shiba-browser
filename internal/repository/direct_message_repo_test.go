package repository_test

import (
	"context"
	"errors"
	"strconv"
	"testing"

	"github.com/jackc/pgx/v5"

	"shiba/internal/repository"
	"shiba/internal/testutil"
)

func TestDirectMessagesBelongToThePair(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)
	ctx := context.Background()
	alice := testutil.CreateTestUser(t, pool, "Alice")
	bob := testutil.CreateTestUser(t, pool, "Bob")
	other := testutil.CreateTestUser(t, pool, "Other")
	messages := repository.NewDirectMessageRepository(pool)
	friends := repository.NewFriendshipRepository(pool)

	if _, err := messages.Send(ctx, alice.ID, bob.ID, "before acceptance"); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatalf("expected unaccepted messages to be rejected, got %v", err)
	}
	request, err := friends.CreateFriendRequest(ctx, alice.ID, bob.ID)
	if err != nil {
		t.Fatal(err)
	}
	if err := friends.AcceptFriendRequest(ctx, request.ID, bob.ID); err != nil {
		t.Fatal(err)
	}
	sent, err := messages.Send(ctx, alice.ID, bob.ID, "Movie tonight?")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := messages.SendReply(ctx, bob.ID, alice.ID, "Yes", &sent.ID); err != nil {
		t.Fatal(err)
	}
	history, err := messages.History(ctx, bob.ID, alice.ID)
	if err != nil || len(history) != 2 || history[0].ID != sent.ID || history[0].Author != "Alice" || history[1].Author != "Bob" || history[1].Reply == nil || history[1].Reply.ID != sent.ID {
		t.Fatalf("unexpected conversation: %v, %v", history, err)
	}
	unrelated, err := messages.History(ctx, other.ID, alice.ID)
	if err != nil || len(unrelated) != 0 {
		t.Fatalf("unrelated user saw messages: %v, %v", unrelated, err)
	}
	otherRequest, err := friends.CreateFriendRequest(ctx, alice.ID, other.ID)
	if err != nil {
		t.Fatal(err)
	}
	if err := friends.AcceptFriendRequest(ctx, otherRequest.ID, other.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := messages.SendReply(ctx, alice.ID, other.ID, "wrong thread", &sent.ID); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatalf("cross-pair reply should fail: %v", err)
	}
	if err := friends.RemoveFriend(ctx, alice.ID, bob.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := messages.Send(ctx, alice.ID, bob.ID, "after removal"); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatalf("expected new messages after removal to be rejected, got %v", err)
	}
}

func TestDirectHistoryLimitsThePairBeforeReversing(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)
	ctx := context.Background()
	a := testutil.CreateTestUser(t, pool, "Alice").ID
	b := testutil.CreateTestUser(t, pool, "Bob").ID
	repo := repository.NewDirectMessageRepository(pool)
	if empty, err := repo.History(ctx, a, b); err != nil || empty == nil || len(empty) != 0 {
		t.Fatalf("empty history must encode as []: %v, %v", empty, err)
	}

	// All rows share a timestamp. Each direction alone exceeds the page size.
	_, err := pool.Exec(ctx, `
		INSERT INTO direct_messages (id, sender_id, recipient_id, content, reply_to_id)
		SELECT lpad(to_hex(i),32,'0')::uuid,
			CASE WHEN i%2=0 THEN $1::uuid ELSE $2::uuid END,
			CASE WHEN i%2=0 THEN $2::uuid ELSE $1::uuid END, i::text,
			CASE WHEN i IN (237,238,240) THEN lpad(to_hex(241-i),32,'0')::uuid END
		FROM generate_series(1,240) i
	`, a, b)
	if err != nil {
		t.Fatal(err)
	}
	for range 2 {
		page, err := repo.History(ctx, a, b)
		if err != nil || len(page) != 100 {
			t.Fatalf("history length %d, error %v", len(page), err)
		}
		for i, msg := range page {
			if msg.Content != strconv.Itoa(141+i) {
				t.Fatalf("unexpected row %d at %d", msg.ID[15], i)
			}
		}
		if page[96].Reply == nil || page[96].Reply.Content != "4" || page[97].Reply == nil || page[97].Reply.Content != "3" || page[98].Reply != nil {
			t.Fatal("reply data leaked between rows")
		}
		if reply := page[99].Reply; reply == nil || reply.Content != "1" || reply.Author != "Bob" {
			t.Fatalf("missing reply outside the page: %v", reply)
		}
		a, b = b, a
	}
}
