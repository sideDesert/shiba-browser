package repository

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const busyGuest = `SELECT 1 FROM direct_guests g
 JOIN direct_sessions d ON d.id=g.session_id AND d.expires_at IS NULL
 JOIN calls c ON c.id=g.call_id AND c.is_active
 WHERE (g.expires_at IS NULL OR g.expires_at>now()) AND `

func (r *ChatroomRepository) InviteGuest(ctx context.Context, actor, session, call, guest uuid.UUID) error {
	return pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, "SELECT id FROM users WHERE id IN ($1,$2) ORDER BY id FOR UPDATE", actor, guest); err != nil {
			return err
		}
		var ok bool
		err := tx.QueryRow(ctx, `SELECT true FROM direct_sessions d
    JOIN calls c ON c.chatroom_id=d.room_id AND c.id=$3 AND c.is_active
    JOIN friendships f ON f.user_id=$1 AND f.friend_id=$4
    WHERE d.id=$2 AND d.expires_at IS NULL AND $1 IN (d.caller,d.recipient)
      AND $4 NOT IN (d.caller,d.recipient) FOR UPDATE OF d,c,f`, actor, session, call, guest).Scan(&ok)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrDirectUnavailable
		}
		if err != nil {
			return err
		}
		var busy bool
		err = tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM direct_sessions WHERE
    (($1 IN (caller,recipient)) AND (expires_at IS NULL OR expires_at>now()))
    OR (caller=$1 AND mode='screening' AND next_check IS NOT NULL))
    OR EXISTS (`+busyGuest+`g.guest=$1)`, guest).Scan(&busy)
		if err != nil {
			return err
		}
		if busy {
			return ErrDirectBusy
		}
		_, err = tx.Exec(ctx, `INSERT INTO direct_guests(session_id,call_id,inviter,guest) VALUES ($1,$2,$3,$4)
    ON CONFLICT (session_id,guest) DO UPDATE SET inviter=excluded.inviter,call_id=excluded.call_id,expires_at=DEFAULT`, session, call, actor, guest)
		return err
	})
}

func (r *ChatroomRepository) guestSession(ctx context.Context, user uuid.UUID) (*DirectSession, error) {
	s := DirectSession{Guest: true, RoomReady: true}
	err := r.pool.QueryRow(ctx, `SELECT d.id,u.id,u.display_name,d.mode,g.expires_at IS NULL
  FROM direct_guests g JOIN direct_sessions d ON d.id=g.session_id AND d.expires_at IS NULL
  JOIN calls c ON c.id=g.call_id AND c.is_active
  JOIN users u ON u.id=g.inviter
  WHERE g.guest=$1 AND (g.expires_at IS NULL OR (g.expires_at>now() AND EXISTS
    (SELECT 1 FROM friendships WHERE user_id=g.inviter AND friend_id=$1)))`, user).
		Scan(&s.ID, &s.Peer, &s.Name, &s.Mode, &s.Accepted)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return &s, err
}

func acceptGuest(ctx context.Context, tx pgx.Tx, user, id uuid.UUID) error {
	var room uuid.UUID
	err := tx.QueryRow(ctx, `SELECT d.room_id FROM direct_guests g
  JOIN direct_sessions d ON d.id=g.session_id AND d.expires_at IS NULL
  JOIN calls c ON c.id=g.call_id AND c.is_active
  JOIN friendships f ON f.user_id=g.inviter AND f.friend_id=g.guest
  WHERE g.guest=$1 AND g.session_id=$2 AND g.expires_at>now() FOR UPDATE OF d,c,g,f`, user, id).Scan(&room)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrDirectUnavailable
	}
	if err != nil {
		return err
	}
	if _, err = tx.Exec(ctx, `INSERT INTO chatroom_members(chatroom_id,user_id,role) VALUES($1,$2,'member')`, room, user); err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `UPDATE direct_guests SET expires_at=NULL WHERE session_id=$1 AND guest=$2`, id, user)
	return err
}
