package repository_test

import (
	"context"
	"testing"

	"github.com/google/uuid"

	"shiba/internal/repository"
	"shiba/internal/testutil"
)

func TestNotificationCursors(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	ctx := context.Background()
	alice := testutil.CreateTestUser(t, pool, uuid.NewString())
	bob := testutil.CreateTestUser(t, pool, uuid.NewString())
	other := testutil.CreateTestUser(t, pool, uuid.NewString())
	room := testutil.CreateTestChatroom(t, pool, bob.ID, "Films")
	store := repository.Notifications{Pool: pool}
	list := func(user uuid.UUID) []repository.Notification {
		t.Helper()
		items, err := store.List(ctx, user, "https://example.test")
		if err != nil {
			t.Fatal(err)
		}
		return items
	}
	friends := repository.NewFriendshipRepository(pool)
	request, err := friends.CreateFriendRequest(ctx, alice.ID, bob.ID)
	if err != nil {
		t.Fatal(err)
	}
	if got := list(bob.ID); len(got) != 1 || got[0].ID != request.ID || got[0].Kind != "request" {
		t.Fatal(got)
	}
	if err := friends.AcceptFriendRequest(ctx, request.ID, bob.ID); err != nil {
		t.Fatal(err)
	}
	dm := repository.NewDirectMessageRepository(pool)
	first, err := dm.Send(ctx, alice.ID, bob.ID, "https://wrong.test/join/123")
	if err != nil {
		t.Fatal(err)
	}
	invite, err := dm.Send(ctx, alice.ID, bob.ID, "https://example.test/join/123")
	if err != nil {
		t.Fatal(err)
	}
	var group uuid.UUID
	if err := pool.QueryRow(ctx, `INSERT INTO chat_messages(chatroom_id,user_id,content) VALUES($1,$2,'hello') RETURNING id`, room.ID, alice.ID).Scan(&group); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO chat_messages(chatroom_id,user_id,content,is_deleted) VALUES($1,$2,'own',false),($1,$3,'deleted',true)`, room.ID, bob.ID, alice.ID); err != nil {
		t.Fatal(err)
	}
	if got := list(bob.ID); len(got) != 2 || got[0].Count != 2 || got[0].Invites != 1 || !got[0].LatestInvite || got[1].Count != 1 || got[1].ID != group {
		t.Fatal(got)
	}
	if len(list(other.ID)) != 0 || len(list(alice.ID)) != 0 {
		t.Fatal("unrelated or outgoing messages leaked")
	}
	read := func(user uuid.UUID, kind string, id uuid.UUID) {
		t.Helper()
		if err := store.Read(ctx, user, kind, id); err != nil {
			t.Fatal(err)
		}
	}
	read(other.ID, "direct", invite.ID)
	read(bob.ID, "direct", first.ID)
	if got := list(bob.ID); len(got) != 2 || got[0].Count != 1 || got[0].ID != invite.ID {
		t.Fatal(got)
	}
	read(bob.ID, "direct", invite.ID)
	read(bob.ID, "direct", first.ID)
	if got := list(bob.ID); len(got) != 1 || got[0].ID != group {
		t.Fatal(got)
	}
	read(bob.ID, "group", group)
	if got := list(bob.ID); len(got) != 0 || got == nil {
		t.Fatalf("expected empty array, got %#v", got)
	}
}
