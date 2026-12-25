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

func TestNotificationDismissals(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	ctx := context.Background()
	user := testutil.CreateTestUser(t, pool, uuid.NewString()).ID
	sender := testutil.CreateTestUser(t, pool, uuid.NewString()).ID
	other := testutil.CreateTestUser(t, pool, uuid.NewString()).ID
	store := repository.Notifications{Pool: pool}
	room := testutil.CreateTestChatroom(t, pool, user, "Cinema")
	send := func() uuid.UUID {
		t.Helper()
		var id uuid.UUID
		if err := pool.QueryRow(ctx, "INSERT INTO chat_messages(chatroom_id,user_id,content) VALUES($1,$2,'hello') RETURNING id", room.ID, sender).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	panel := func(want int) []repository.NotificationItem {
		t.Helper()
		items, err := store.Panel(ctx, user, "https://example.test", nil, uuid.Nil)
		if err != nil || len(items) != want {
			t.Fatalf("panel: %+v %v", items, err)
		}
		return items
	}
	dismiss := func(kind string, id uuid.UUID, scope string) uuid.UUID {
		t.Helper()
		batch, err := store.Dismiss(ctx, user, kind, id, scope)
		if err != nil {
			t.Fatal(err)
		}
		return batch
	}
	req, err := repository.NewFriendshipRepository(pool).CreateFriendRequest(ctx, other, user)
	if err != nil {
		t.Fatal(err)
	}
	first, second := send(), send()
	items := panel(3)
	if items[0].ID != second || items[0].Preview != "hello" {
		t.Fatal(items)
	}
	older, err := store.Panel(ctx, user, "", &items[0].CreatedAt, second)
	if err != nil || len(older) != 2 || older[0].ID != first {
		t.Fatal(older, err)
	}
	dismiss("group", first, "item")
	panel(2)
	third := send()
	batch := dismiss("group", second, "stack")
	if panel(2)[0].ID != third {
		t.Fatal("new arrival cleared")
	}
	if err := store.Undo(ctx, other, batch); err != nil {
		t.Fatal(err)
	}
	panel(2)
	if err := store.Undo(ctx, user, batch); err != nil {
		t.Fatal(err)
	}
	panel(3)
	all := dismiss("group", third, "all")
	panel(0)
	summary, err := store.List(ctx, user, "")
	if err != nil || len(summary) != 2 || summary[0].Count != 3 || summary[1].ID != req.ID || summary[0].Visible != 0 || summary[1].Visible != 0 {
		t.Fatal(summary, err)
	}
	if err := store.Read(ctx, user, "group", third); err != nil {
		t.Fatal(err)
	}
	if err := store.Undo(ctx, user, all); err != nil {
		t.Fatal(err)
	}
	if panel(1)[0].ID != req.ID {
		t.Fatal("undo resurrected read messages")
	}
}

func TestRoomInvitations(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	ctx := context.Background()
	alice := testutil.CreateTestUser(t, pool, uuid.NewString())
	bob := testutil.CreateTestUser(t, pool, uuid.NewString())
	room := testutil.CreateTestChatroom(t, pool, alice.ID, "Films")
	friends := repository.NewFriendshipRepository(pool)
	request, err := friends.CreateFriendRequest(ctx, alice.ID, bob.ID)
	if err != nil {
		t.Fatal(err)
	}
	if err = friends.AcceptFriendRequest(ctx, request.ID, bob.ID); err != nil {
		t.Fatal(err)
	}
	dm := repository.NewDirectMessageRepository(pool)
	rooms := repository.NewChatroomRepository(pool)
	const origin = "https://example.test"
	check := func(count int) {
		t.Helper()
		items, err := rooms.Invitations(ctx, bob.ID, origin)
		if err != nil || len(items) != count || count > 0 && (items[0].ID != room.ID || items[0].From != alice.DisplayName || items[0].Code != room.InviteCode) {
			t.Fatalf("items=%v err=%v", items, err)
		}
	}
	send := func(text string) {
		t.Helper()
		m, err := dm.Send(ctx, alice.ID, bob.ID, text)
		if err != nil {
			t.Fatal(err)
		}
		if err = (repository.Notifications{Pool: pool}).Read(ctx, bob.ID, "direct", m.ID); err != nil {
			t.Fatal(err)
		}
	}
	send("https://wrong.test/join/" + room.InviteCode)
	send(origin + "/join/" + room.InviteCode + "?bad")
	check(0)
	send(origin + "/join/" + room.InviteCode)
	send(origin + "/join/" + room.InviteCode)
	send("Ready?")
	check(1)
	if err = rooms.AddMember(ctx, room.ID, bob.ID, "member"); err != nil {
		t.Fatal(err)
	}
	check(0)
}
