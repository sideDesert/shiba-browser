package repository_test

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"

	"shiba/internal/repository"
	"shiba/internal/testutil"
)

func TestDirectSession(t *testing.T) {
	ctx := context.Background()
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)
	rooms := repository.NewChatroomRepository(pool)
	a := testutil.CreateTestUser(t, pool, "A").ID
	b := testutil.CreateTestUser(t, pool, "B").ID
	c := testutil.CreateTestUser(t, pool, "C").ID
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	sql := func(query string, args ...any) { t.Helper(); _, err := pool.Exec(ctx, query, args...); must(err) }
	if _, err := rooms.InviteDirect(ctx, a, b, "call"); !errors.Is(err, repository.ErrDirectUnavailable) {
		t.Fatal("nonfriend", err)
	}
	sql("INSERT INTO friendships(user_id,friend_id) VALUES($1,$2),($2,$1),($3,$1),($1,$3)", a, b, c)
	results := make(chan error, 2)
	for _, pair := range [][2]uuid.UUID{{a, b}, {b, a}} {
		go func() { _, err := rooms.InviteDirect(ctx, pair[0], pair[1], "call"); results <- err }()
	}
	first, second := <-results, <-results
	if (first == nil) == (second == nil) || !errors.Is(errors.Join(first, second), repository.ErrDirectBusy) {
		t.Fatal(first, second)
	}
	ring, err := rooms.DirectSession(ctx, b, uuid.Nil)
	must(err)
	if ring == nil || ring.Accepted {
		t.Fatal(ring)
	}
	must(rooms.EndDirect(ctx, b, ring.ID))
	if err := rooms.AcceptDirect(ctx, a, ring.ID); !errors.Is(err, repository.ErrDirectUnavailable) {
		t.Fatal(err)
	}
	pending, err := rooms.InviteDirect(ctx, a, b, "call")
	must(err)
	sql("INSERT INTO calls(chatroom_id,started_by,livekit_room) VALUES ($1,$2,'ringing')", pending, a)
	cleaned := false
	cleanup := func(context.Context, string) error { cleaned = true; return nil }
	must(rooms.SweepDirect(ctx, nil, cleanup))
	if cleaned {
		t.Fatal("ringing call stopped")
	}
	must(rooms.EndDirect(ctx, b, pending))
	must(rooms.SweepDirect(ctx, nil, cleanup))
	if !cleaned {
		t.Fatal("declined call still running")
	}
	declined, err := rooms.DirectSession(ctx, a, pending)
	must(err)
	if declined == nil || !declined.Declined || declined.Name != "B" {
		t.Fatal(declined)
	}
	for _, lookup := range [][2]uuid.UUID{{a, uuid.Nil}, {b, pending}, {c, pending}} {
		s, err := rooms.DirectSession(ctx, lookup[0], lookup[1])
		must(err)
		if s != nil {
			t.Fatal(s)
		}
	}
	id, err := rooms.InviteDirect(ctx, a, b, "screening")
	must(err)
	host, err := rooms.DirectSession(ctx, a, id)
	must(err)
	if host == nil || !host.RoomReady || host.Accepted || !host.Outgoing {
		t.Fatal(host)
	}
	member, err := rooms.GetMember(ctx, id, a)
	must(err)
	if !member.Role.CanStartCall() {
		t.Fatal("host cannot start")
	}
	if _, err := rooms.GetMember(ctx, id, b); !errors.Is(err, repository.ErrMemberNotFound) {
		t.Fatal("guest admitted before acceptance", err)
	}
	sql("INSERT INTO calls(chatroom_id,started_by,livekit_room) VALUES ($1,$2,'direct-test')", id, a)
	for _, user := range []uuid.UUID{a, c} {
		if err := rooms.AcceptDirect(ctx, user, id); !errors.Is(err, repository.ErrDirectUnavailable) {
			t.Fatal("accepted by wrong user", err)
		}
	}
	must(rooms.EndDirect(ctx, c, id))
	must(rooms.AcceptDirect(ctx, b, id))
	for _, user := range []uuid.UUID{a, b} {
		s, err := rooms.DirectSession(ctx, user, id)
		must(err)
		if s == nil || !s.Accepted || s.ID != id || s.Outgoing != (user == a) || s.Mode != "screening" {
			t.Fatal(s)
		}
		list, err := rooms.GetUserChatrooms(ctx, user)
		must(err)
		if len(list) != 0 {
			t.Fatal("temporary room listed")
		}
	}
	var code string
	must(pool.QueryRow(ctx, "SELECT invite_code FROM chatrooms WHERE id=$1", id).Scan(&code))
	if _, err := rooms.GetByInviteCode(ctx, code); !errors.Is(err, repository.ErrInvalidInviteCode) {
		t.Fatal("joinable by code", err)
	}
	if n, err := rooms.AddFriends(ctx, id, a, []uuid.UUID{c}); err == nil || n != 0 {
		t.Fatal("third party added", n, err)
	}
	members, err := rooms.GetMembers(ctx, id)
	must(err)
	if len(members) != 2 {
		t.Fatal(members)
	}
	sql("UPDATE direct_sessions SET next_check=now() WHERE id=$1", id)
	connected, checks := true, 0
	present := func(context.Context, string, uuid.UUID, uuid.UUID) (bool, error) {
		checks++
		return connected, nil
	}
	stopped, removed := false, false
	rooms.StopRoomBrowser = func(context.Context, uuid.UUID) error { stopped = true; return nil }
	remove := func(context.Context, string) error { removed = true; return nil }
	must(rooms.SweepDirect(ctx, present, remove))
	if checks != 1 || stopped || removed {
		t.Fatal("live call rechecked or stopped")
	}
	sql("UPDATE direct_sessions SET next_check=now() WHERE id=$1", id)
	for _, confirmErr := range []error{errors.New("presence unavailable"), nil} {
		checks = 0
		rejoin := func(context.Context, string, uuid.UUID, uuid.UUID) (bool, error) {
			checks++
			if checks == 1 {
				return false, nil
			}
			return confirmErr == nil, confirmErr
		}
		if err := rooms.SweepDirect(ctx, rejoin, remove); !errors.Is(err, confirmErr) || checks != 2 || stopped || removed {
			t.Fatal("unconfirmed absence", err, checks, stopped, removed)
		}
	}
	sql("UPDATE direct_sessions SET next_check=now() WHERE id=$1", id)
	calls := repository.NewCallRepository(pool)
	rejoined := func(ctx context.Context, _ string, caller, _ uuid.UUID) (bool, error) {
		checks++
		if checks == 2 {
			token := uuid.New()
			next := repository.Admission{ID: &token}
			call, err := calls.PrepareAdmission(ctx, id, caller, &next)
			must(err)
			_, err = calls.AdmitParticipant(ctx, call.ID, member, next)
			must(err)
		}
		return false, nil
	}
	for range 2 { // First admission, then renewal without leaving the call.
		checks = 0
		must(rooms.SweepDirect(ctx, rejoined, remove))
		if checks != 2 || stopped || removed {
			t.Fatal("fresh admission ignored")
		}
	}
	connected, checks = false, 0
	must(rooms.SweepDirect(ctx, present, remove))
	if checks != 2 || !stopped || !removed {
		t.Fatal("orphaned media")
	}
	if _, err := rooms.GetByID(ctx, id); !errors.Is(err, repository.ErrChatroomNotFound) {
		t.Fatal("room survived", err)
	}
	id, err = rooms.InviteDirect(ctx, a, b, "call")
	must(err)
	sql("UPDATE direct_sessions SET expires_at=now() WHERE id=$1", id)
	if err := rooms.AcceptDirect(ctx, b, id); !errors.Is(err, repository.ErrDirectUnavailable) {
		t.Fatal("expired invitation", err)
	}
	must(rooms.EndDirect(ctx, b, id))
	expired, err := rooms.DirectSession(ctx, a, id)
	must(err)
	if expired != nil {
		t.Fatal(expired)
	}
}

func TestDirectScreeningWithoutGuest(t *testing.T) {
	ctx := context.Background()
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)
	rooms := repository.NewChatroomRepository(pool)
	host := testutil.CreateTestUser(t, pool, "Host").ID
	guest := testutil.CreateTestUser(t, pool, "Guest").ID
	other := testutil.CreateTestUser(t, pool, "Other").ID
	exec := func(query string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, query, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec("INSERT INTO friendships(user_id,friend_id) VALUES($1,$2),($2,$1),($2,$3),($3,$2)", host, guest, other)
	for _, outcome := range []string{"decline", "timeout"} {
		t.Run(outcome, func(t *testing.T) {
			id, err := rooms.InviteDirect(ctx, host, guest, "screening")
			if err != nil {
				t.Fatal(err)
			}
			exec("INSERT INTO calls(chatroom_id,started_by,livekit_room) VALUES ($1,$2,$3)", id, host, outcome)
			if outcome == "decline" {
				if err := rooms.EndDirect(ctx, guest, id); err != nil {
					t.Fatal(err)
				}
			} else {
				exec("UPDATE direct_sessions SET expires_at=now() WHERE id=$1", id)
			}
			s, err := rooms.DirectSession(ctx, host, id)
			if err != nil || s == nil || s.ID != id || !s.RoomReady || !s.Solo || s.Accepted || s.Declined {
				t.Fatal(s, err)
			}
			if s, err := rooms.DirectSession(ctx, guest, id); err != nil || s != nil {
				t.Fatal(s, err)
			}
			if err := rooms.AcceptDirect(ctx, guest, id); !errors.Is(err, repository.ErrDirectUnavailable) {
				t.Fatal("late acceptance", err)
			}
			if _, err := rooms.InviteDirect(ctx, host, guest, "call"); !errors.Is(err, repository.ErrDirectBusy) {
				t.Fatal("host not busy", err)
			}
			otherID, err := rooms.InviteDirect(ctx, guest, other, "call")
			if err != nil {
				t.Fatal(err)
			}
			if err := rooms.EndDirect(ctx, guest, otherID); err != nil {
				t.Fatal(err)
			}
			online, checked, removed := true, false, false
			present := func(_ context.Context, _ string, caller, recipient uuid.UUID) (bool, error) {
				checked = true
				return online && caller == host && recipient == uuid.Nil, nil
			}
			remove := func(context.Context, string) error { removed = true; return nil }
			exec("UPDATE direct_sessions SET next_check=now() WHERE id=$1", id)
			if err := rooms.SweepDirect(ctx, present, remove); err != nil {
				t.Fatal(err)
			}
			if !checked || removed {
				t.Fatal("host lost screening")
			}
			if outcome == "decline" {
				if err := rooms.EndDirect(ctx, host, id); err != nil {
					t.Fatal(err)
				}
			} else {
				online = false
				exec("UPDATE direct_sessions SET next_check=now() WHERE id=$1", id)
			}
			if err := rooms.SweepDirect(ctx, present, remove); err != nil {
				t.Fatal(err)
			}
			if !removed {
				t.Fatal("abandoned screening still running")
			}
		})
	}
}

func TestDirectGuests(t *testing.T) {
	ctx := context.Background()
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)
	rooms := repository.NewChatroomRepository(pool)
	a := testutil.CreateTestUser(t, pool, "Caller").ID
	b := testutil.CreateTestUser(t, pool, "Recipient").ID
	c := testutil.CreateTestUser(t, pool, "Guest").ID
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	denied := func(err error) {
		t.Helper()
		if !errors.Is(err, repository.ErrDirectUnavailable) {
			t.Fatal("expected unavailable", err)
		}
	}
	exec := func(q string, args ...any) { t.Helper(); _, err := pool.Exec(ctx, q, args...); must(err) }
	exec("INSERT INTO friendships(user_id,friend_id) VALUES($1,$2),($2,$1),($2,$3),($3,$2)", a, b, c)
	id, err := rooms.InviteDirect(ctx, a, b, "call")
	must(err)
	call := uuid.New()
	exec("INSERT INTO calls(id,chatroom_id,started_by,livekit_room) VALUES ($1,$2,$3,'guest-test')", call, id, a)
	invite := func() error { return rooms.InviteGuest(ctx, b, id, call, c) }
	denied(invite())
	must(rooms.AcceptDirect(ctx, b, id))
	denied(rooms.InviteGuest(ctx, a, id, call, c))
	denied(rooms.InviteGuest(ctx, b, id, uuid.New(), c))
	denied(rooms.InviteGuest(ctx, c, id, call, b))
	must(invite())
	if _, err = rooms.GetMember(ctx, id, c); !errors.Is(err, repository.ErrMemberNotFound) {
		t.Fatal("admitted while ringing", err)
	}
	if !errors.Is(invite(), repository.ErrDirectBusy) {
		t.Fatal("duplicate invitation")
	}
	s, err := rooms.DirectSession(ctx, c, uuid.Nil)
	must(err)
	if s == nil || s.ID != id || s.Peer != b || !s.Guest || s.Accepted || s.Outgoing {
		t.Fatal(s)
	}
	must(rooms.EndDirect(ctx, c, id))
	denied(rooms.AcceptDirect(ctx, c, id))
	must(invite())
	exec("UPDATE direct_guests SET expires_at=now() WHERE guest=$1", c)
	denied(rooms.AcceptDirect(ctx, c, id))
	must(invite())
	must(rooms.AcceptDirect(ctx, c, id))
	denied(rooms.AcceptDirect(ctx, c, id))
	s, err = rooms.DirectSession(ctx, c, id)
	must(err)
	if s == nil || !s.Accepted || !s.Guest {
		t.Fatal(s)
	}
	_, err = rooms.GetMember(ctx, id, c)
	must(err)
	list, err := rooms.GetUserChatrooms(ctx, c)
	must(err)
	if len(list) != 0 {
		t.Fatal("guest gained a permanent room")
	}
	must(rooms.EndDirect(ctx, c, id))
	if _, err = rooms.GetMember(ctx, id, c); !errors.Is(err, repository.ErrMemberNotFound) {
		t.Fatal("access retained", err)
	}
	for _, user := range []uuid.UUID{a, b} {
		s, err := rooms.DirectSession(ctx, user, id)
		must(err)
		if s == nil || !s.Accepted || s.Guest {
			t.Fatal("original call interrupted", s)
		}
	}
	must(invite())
	must(rooms.EndDirect(ctx, a, id))
	denied(rooms.AcceptDirect(ctx, c, id))
	if s, err := rooms.DirectSession(ctx, c, id); err != nil || s != nil {
		t.Fatal("stale invitation", s, err)
	}
}
