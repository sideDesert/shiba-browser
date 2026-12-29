package repository

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"shiba/internal/models"
	"shiba/internal/testutil"
)

func browserCall(t *testing.T, p *pgxpool.Pool, name string) models.Call {
	t.Helper()
	owner := testutil.CreateTestUser(t, p, name)
	room := testutil.CreateTestChatroom(t, p, owner.ID, name)
	call := models.Call{ChatroomID: room.ID, LiveKitRoom: name, StartedBy: owner.ID}
	if err := NewCallRepository(p).Create(t.Context(), &call); err != nil {
		t.Fatal(err)
	}
	if _, err := NewCallRepository(p).AddParticipant(t.Context(), call.ID, owner.ID); err != nil {
		t.Fatal(err)
	}
	return call
}

func TestBrowserStartProtectsOwnershipWithoutBlockingChat(t *testing.T) {
	p := testutil.GetTestDB(t)
	defer p.Close()
	defer testutil.CleanupDB(t, p)
	ctx, cancel := context.WithTimeout(t.Context(), 8*time.Second)
	defer cancel()
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	rooms := NewChatroomRepository(p)
	call, other := browserCall(t, p, "host"), browserCall(t, p, "guest")
	room, host, guest := call.ChatroomID, call.StartedBy, other.StartedBy
	peer := testutil.CreateTestUser(t, p, "peer")
	must(rooms.AddMember(ctx, room, guest, models.RoleMember))
	_, err := NewCallRepository(p).AddParticipant(ctx, call.ID, guest)
	must(err)
	_, err = p.Exec(ctx, "INSERT INTO friendships(user_id,friend_id) VALUES($1,$2)", host, guest)
	must(err)
	_, err = p.Exec(ctx, "INSERT INTO direct_sessions(id,room_id,caller,recipient,mode,expires_at) VALUES ($1,$1,$2,$3,'screening',NULL)", room, host, peer.ID)
	must(err)
	_, err = p.Exec(ctx, "INSERT INTO direct_guests(session_id,call_id,inviter,guest,expires_at) VALUES ($1,$2,$3,$4,NULL)", room, call.ID, host, guest)
	must(err)

	// Independent admission, shared PostgreSQL locks. Bound the test's competing writes.
	cfg := p.Config()
	cfg.ConnConfig.RuntimeParams["lock_timeout"] = "100ms"
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	must(err)
	defer pool.Close()
	replica := NewChatroomRepository(pool)
	unexpected := func(string) error { return errors.New("unexpected start") }
	disconnect := func(context.Context, string, uuid.UUID) error { return errors.New("unexpected disconnect") }
	_, err = rooms.WithBrowserOwner(ctx, guest, call.ID, "", func(string) error {
		message := models.Message{ChatroomID: room, UserID: host, Content: "hello"}
		must(NewMessageRepository(pool).Create(ctx, &message))
		must((Notifications{Pool: pool}).Read(ctx, guest, "group", message.ID))
		_, err := NewDirectMessageRepository(pool).Send(ctx, host, guest, "reply")
		must(err)

		if _, err := replica.WithBrowserOwner(ctx, guest, other.ID, "", unexpected); !errors.Is(err, ErrBrowserBusy) {
			t.Fatalf("second profile start: %v", err)
		}
		for action, err := range map[string]error{
			"role":          replica.ChangeRole(ctx, room, guest, host, models.RoleAdmin),
			"ban":           replica.BanMember(ctx, room, guest, disconnect, host),
			"kick":          replica.RemoveMember(ctx, room, guest, disconnect, host),
			"leave":         replica.LeaveChatroom(ctx, room, guest, disconnect),
			"guest removal": replica.EndDirect(ctx, guest, room),
			"room deletion": replica.Delete(ctx, room, host),
			"profile clear": replica.DeleteUserData(ctx, guest, false, func() error { return errors.New("profile erased") }),
			"call end":      NewCallRepository(pool).EndCall(ctx, call.ID),
		} {
			var lock *pgconn.PgError
			if !errors.As(err, &lock) || lock.Code != "55P03" {
				t.Errorf("%s should have been locked: %v", action, err)
			}
		}
		return nil
	})
	must(err)
	must(replica.EndDirect(ctx, guest, room))
	if _, err := rooms.WithBrowserOwner(ctx, guest, call.ID, "", unexpected); !errors.Is(err, ErrInsufficientRole) {
		t.Fatalf("removed guest: %v", err)
	}
	_, err = rooms.WithBrowserOwner(ctx, guest, other.ID, "", func(string) error { return nil })
	must(err)
}

func TestSlowBrowserLaunchReservesPoolForOtherRooms(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	defer testutil.CleanupDB(t, pool)
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	config := pool.Config()
	config.MaxConns = 2
	small, err := pgxpool.NewWithConfig(ctx, config)
	if err != nil {
		t.Fatal(err)
	}
	defer small.Close()
	rooms := NewChatroomRepository(small)
	slow, separate := browserCall(t, pool, "slow"), browserCall(t, pool, "separate")
	_, err = rooms.WithBrowserOwner(ctx, slow.StartedBy, slow.ID, "", func(string) error {
		start := func(ctx context.Context) error {
			_, err := rooms.WithBrowserOwner(ctx, separate.StartedBy, separate.ID, "", func(string) error {
				t.Fatal("saturated admission should not run callback")
				return nil
			})
			return err
		}
		cancelled, stop := context.WithCancel(ctx)
		stop()
		if err := start(cancelled); !errors.Is(err, context.Canceled) {
			t.Fatalf("cancelled start: %v", err)
		}
		before := small.Stat().AcquireCount()
		if err := start(ctx); !errors.Is(err, ErrBrowserBusy) {
			t.Fatalf("excess start: %v", err)
		}
		if small.Stat().AcquireCount() != before+1 || small.Stat().AcquiredConns() != 1 {
			t.Fatal("excess start should only use a short preflight query")
		}
		return rooms.WithBrowserStop(ctx, separate.StartedBy, separate.ID, func(room string) error {
			if room != separate.LiveKitRoom {
				t.Fatal("wrong stop target")
			}
			return nil
		})
	})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := rooms.WithBrowserOwner(ctx, separate.StartedBy, separate.ID, "", func(string) error { return nil }); err != nil {
		t.Fatal(err)
	}
}

func TestBrowserStartRechecksMembershipAfterWaiting(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	defer testutil.CleanupDB(t, pool)
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	rooms := NewChatroomRepository(pool)
	call := browserCall(t, pool, "host")
	user := testutil.CreateTestUser(t, pool, "guest")
	if err := rooms.AddMember(ctx, call.ChatroomID, user.ID, models.RoleMember); err != nil {
		t.Fatal(err)
	}
	if _, err := NewCallRepository(pool).AddParticipant(ctx, call.ID, user.ID); err != nil {
		t.Fatal(err)
	}
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	if _, err := rooms.lockAdminChange(ctx, tx, call.ChatroomID, user.ID, call.StartedBy, BanMember); err != nil {
		t.Fatal(err)
	}
	if _, err := tx.Exec(ctx, "UPDATE chatroom_members SET is_banned=true WHERE chatroom_id=$1 AND user_id=$2", call.ChatroomID, user.ID); err != nil {
		t.Fatal(err)
	}

	// Wait for the query to see the old version and block on the admin lock.
	done := make(chan error, 1)
	go func() {
		_, err := rooms.WithBrowserOwner(ctx, user.ID, call.ID, "", func(string) error { return errors.New("stale permission") })
		done <- err
	}()
	for {
		var blocked bool
		if err := tx.QueryRow(ctx, "SELECT EXISTS (SELECT 1 FROM pg_locks WHERE NOT granted AND pg_backend_pid()=ANY(pg_blocking_pids(pid)))").Scan(&blocked); err != nil {
			t.Fatal(err)
		}
		if blocked {
			break
		}
		select {
		case err := <-done:
			t.Fatalf("did not wait for ban: %v", err)
		case <-time.After(time.Millisecond):
		}
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if err := <-done; !errors.Is(err, ErrInsufficientRole) {
		t.Fatalf("ban ignored: %v", err)
	}
}

func TestBrowserAdmissionLimits(t *testing.T) {
	a := newBrowserAdmission(2)
	owner, call := uuid.New(), uuid.New()
	if !a.reserve(owner, call) || a.reserve(owner, uuid.New()) || a.reserve(uuid.New(), call) {
		t.Fatal("expected one reservation per owner and per call")
	}
	for range 3 {
		if !a.reserve(uuid.New(), uuid.New()) {
			t.Fatal("distinct launch rejected early")
		}
	}
	if a.reserve(uuid.New(), uuid.New()) {
		t.Fatal("queue not bounded")
	}
	a.release(owner, call)
	if !a.reserve(owner, call) {
		t.Fatal("reservation remained busy after release")
	}
}
