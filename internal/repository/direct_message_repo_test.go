package repository_test

import (
	"context"
	"errors"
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
