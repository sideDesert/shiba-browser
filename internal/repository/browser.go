package repository

import (
	"context"
	"errors"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

var (
	ErrOwnsRooms   = errors.New("leave or delete your groups before deleting your account")
	ErrBrowserBusy = errors.New("browser start busy")
)

// Pending launches hold neither a transaction nor a connection. Admit at
// most four waves (including the running one) and only one request for
// each owner or call. PostgreSQL still arbitrates across replicas.
type browserAdmission struct {
	slots         chan struct{}
	mu            sync.Mutex
	owners, calls map[uuid.UUID]bool
}

func newBrowserAdmission(n int32) browserAdmission {
	return browserAdmission{slots: make(chan struct{}, max(1, n/2)), owners: make(map[uuid.UUID]bool), calls: make(map[uuid.UUID]bool)}
}

func (a *browserAdmission) reserve(owner, call uuid.UUID) bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.owners[owner] || a.calls[call] || len(a.calls) >= 4*cap(a.slots) {
		return false
	}
	a.owners[owner], a.calls[call] = true, true
	return true
}

func (a *browserAdmission) release(owner, call uuid.UUID) {
	a.mu.Lock()
	defer a.mu.Unlock()
	delete(a.owners, owner)
	delete(a.calls, call)
}

func (r *ChatroomRepository) WithBrowserOwner(ctx context.Context, userID, callID uuid.UUID, expected string, start func(string) error) (uuid.UUID, error) {
	// Lounge supplies the revision from the preceding call lookup. Older
	// callers have no ordering information until this read. Reject them
	// rather than queue behind a completely occupied pool.
	if expected == "" {
		if stat := r.pool.Stat(); stat.AcquiredConns() == stat.MaxConns() {
			return uuid.Nil, ErrBrowserBusy
		}
	}
	// The revision is an opaque concurrency check, never authorization.
	// Read membership here and recheck it under lock before launching.
	var roomID uuid.UUID
	var version string
	var matches bool
	err := r.pool.QueryRow(ctx, `
		SELECT p.xmin::text, c.chatroom_id, $3='' OR $3=md5(p.id::text || '-' || p.xmin::text)
		FROM calls c JOIN call_participants p ON p.call_id=c.id
		JOIN chatroom_members m ON m.chatroom_id=c.chatroom_id AND m.user_id=p.user_id
		WHERE c.id=$1 AND c.is_active AND p.user_id=$2 AND p.left_at IS NULL
		AND m.role IN ('master','admin','member') AND NOT m.is_banned`, callID, userID, expected).Scan(&version, &roomID, &matches)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, ErrInsufficientRole
	}
	if err != nil {
		return uuid.Nil, err
	}
	if !matches {
		return uuid.Nil, ErrBrowserBusy
	}

	a := &r.browserStarts
	if !a.reserve(userID, callID) {
		return uuid.Nil, ErrBrowserBusy
	}
	defer a.release(userID, callID)
	// Leave four seconds of a fresh seven-second command for launch.
	select {
	case a.slots <- struct{}{}:
		defer func() { <-a.slots }()
	case <-ctx.Done():
		return uuid.Nil, ctx.Err()
	case <-time.After(3 * time.Second):
		return uuid.Nil, ErrBrowserBusy
	}
	return roomID, r.withBrowserOwner(ctx, userID, callID, version, start)
}

// A user stopping an existing worker should not queue behind unrelated launches.
func (r *ChatroomRepository) WithBrowserStop(ctx context.Context, userID, callID uuid.UUID, stop func(string) error) error {
	return r.withBrowserOwner(ctx, userID, callID, "", stop)
}

// The room lock serializes Pod creation with role changes, departure and room deletion.
// The user lock also protects profile removal across different rooms and API replicas.
func (r *ChatroomRepository) withBrowserOwner(ctx context.Context, userID, callID uuid.UUID, version string, apply func(string) error) error {
	return pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, "SET LOCAL lock_timeout = '250ms'"); err != nil {
			return err
		}
		// NO KEY UPDATE allows message foreign-key checks. Admin changes and
		// departures lock the room and membership FOR UPDATE. KEY SHARE on
		// membership also blocks guest deletion but lets read cursors advance.
		var room string
		err := tx.QueryRow(ctx, `
			SELECT c.livekit_room FROM calls c
			JOIN chatrooms r ON r.id=c.chatroom_id
			JOIN users u ON u.id=$2
			JOIN chatroom_members m ON m.chatroom_id=r.id AND m.user_id=u.id
			WHERE c.id=$1 AND c.is_active AND m.role IN ('master','admin','member') AND NOT m.is_banned
			FOR NO KEY UPDATE OF r,u,c FOR KEY SHARE OF m`, callID, userID).Scan(&room)
		var lockErr *pgconn.PgError
		if errors.As(err, &lockErr) && lockErr.Code == "55P03" {
			return ErrBrowserBusy
		}
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrInsufficientRole
		}
		if err != nil {
			return err
		}
		// Stop runs under the same owner and call locks as Start. Advance
		// only this participant's row version even when no pod exists.
		// A rejected Stop rolls back the update. Re-read after acquiring
		// the locks in a separate statement for a fresh READ COMMITTED
		// snapshot. Leave, rejoin or moderation also invalidates a waiter.
		if version == "" {
			_, err = tx.Exec(ctx, `UPDATE call_participants SET joined_at=joined_at WHERE call_id=$1 AND user_id=$2 AND left_at IS NULL`, callID, userID)
		} else {
			var current bool
			err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM call_participants WHERE call_id=$1 AND user_id=$2 AND left_at IS NULL AND xmin::text=$3)`, callID, userID, version).Scan(&current)
			if err == nil && !current {
				return ErrBrowserBusy
			}
		}
		if errors.As(err, &lockErr) && lockErr.Code == "55P03" {
			return ErrBrowserBusy
		}
		if err != nil {
			return err
		}
		return apply(room)
	})
}

func (r *ChatroomRepository) DeleteUserData(ctx context.Context, id uuid.UUID, account bool, clearProfile func() error) error {
	return pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error {
		var locked uuid.UUID
		if err := tx.QueryRow(ctx, "SELECT id FROM users WHERE id=$1 FOR UPDATE", id).Scan(&locked); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrUserNotFound
			}
			return err
		}
		if account {
			var owns bool
			if err := tx.QueryRow(ctx, "SELECT EXISTS(SELECT 1 FROM chatrooms WHERE master_id=$1)", id).Scan(&owns); err != nil {
				return err
			}
			if owns {
				return ErrOwnsRooms
			}
			if _, err := tx.Exec(ctx, "DELETE FROM users WHERE id=$1", id); err != nil {
				return err
			}
		}
		return clearProfile()
	})
}
