package repository

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

var (
	ErrOwnsRooms   = errors.New("leave or delete your groups before deleting your account")
	ErrBrowserBusy = errors.New("browser start busy")
)

func (r *ChatroomRepository) WithBrowserOwner(ctx context.Context, userID, callID uuid.UUID, start func(string) error) error {
	// Leave capacity for messages and other calls while the start callback
	// waits on external services. Queue briefly before taking a connection.
	select {
	case r.browserStarts <- struct{}{}:
		defer func() { <-r.browserStarts }()
	case <-ctx.Done():
		return ctx.Err()
	case <-time.After(500 * time.Millisecond):
		return ErrBrowserBusy
	}

	return r.withBrowserOwner(ctx, userID, callID, start)
}

// A user stopping an existing worker should not queue behind unrelated launches.
func (r *ChatroomRepository) WithBrowserStop(ctx context.Context, userID, callID uuid.UUID, stop func(string) error) error {
	return r.withBrowserOwner(ctx, userID, callID, stop)
}

// The room lock serializes Pod creation with role changes, departure and room deletion.
// The user lock also protects profile removal across different rooms and API replicas.
func (r *ChatroomRepository) withBrowserOwner(ctx context.Context, userID, callID uuid.UUID, apply func(string) error) error {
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
