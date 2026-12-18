package repository

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

var ErrOwnsRooms = errors.New("transfer or delete owned rooms before deleting your account")

// The room lock serializes Pod creation with transfer, succession and room deletion.
// The user lock also protects profile removal across different rooms and API replicas.
func (r *ChatroomRepository) WithBrowserOwner(ctx context.Context, userID, callID uuid.UUID, start func(string) error) error {
	return pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error {
		var room string
		err := tx.QueryRow(ctx, `
			SELECT c.livekit_room FROM calls c
			JOIN chatrooms r ON r.id=c.chatroom_id
			JOIN users u ON u.id=r.master_id
			JOIN chatroom_members m ON m.chatroom_id=r.id AND m.user_id=u.id
			WHERE c.id=$1 AND c.is_active AND r.master_id=$2 AND m.role='master' AND NOT m.is_banned
			FOR UPDATE OF r,u,c`, callID, userID).Scan(&room)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrInsufficientRole
		}
		if err != nil {
			return err
		}
		return start(room)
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
