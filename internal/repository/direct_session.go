package repository

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

var ErrDirectBusy = errors.New("a direct call is already pending or active")
var ErrDirectUnavailable = errors.New("direct invitation unavailable")

type DirectSession struct {
	ID        uuid.UUID `json:"id"`
	Peer      uuid.UUID `json:"peer"`
	Name      string    `json:"name"`
	Mode      string    `json:"mode"`
	Outgoing  bool      `json:"outgoing"`
	RoomReady bool      `json:"roomReady"`
	Accepted  bool      `json:"accepted"`
	Solo      bool      `json:"solo,omitempty"`
	Guest     bool      `json:"guest,omitempty"`
	Declined  bool      `json:"declined,omitempty"`
}

func (r *ChatroomRepository) DirectSession(ctx context.Context, user, watching uuid.UUID) (*DirectSession, error) {
	var s DirectSession
	err := r.pool.QueryRow(ctx, `
		SELECT d.id,u.id,u.display_name,d.mode,d.caller=$1,d.room_id IS NOT NULL,d.expires_at IS NULL,
			d.mode='screening' AND coalesce(d.expires_at<=now(),false) AND d.next_check IS NOT NULL,
			d.mode='call' AND d.expires_at IS NOT NULL AND d.next_check IS NOT NULL AS declined
		FROM direct_sessions d JOIN users u ON u.id=CASE WHEN d.caller=$1 THEN d.recipient ELSE d.caller END
		JOIN friendships f ON f.user_id=$1 AND f.friend_id=u.id
		WHERE ((d.caller=$1 OR d.recipient=$1) AND (d.expires_at IS NULL OR d.expires_at>now()))
		   OR (d.caller=$1 AND d.mode='screening' AND d.next_check IS NOT NULL)
		   OR (d.caller=$1 AND d.mode='call' AND d.id=$2 AND d.expires_at<=now() AND d.next_check>now())
		ORDER BY declined DESC LIMIT 1`, user, watching).
		Scan(&s.ID, &s.Peer, &s.Name, &s.Mode, &s.Outgoing, &s.RoomReady, &s.Accepted, &s.Solo, &s.Declined)
	if errors.Is(err, pgx.ErrNoRows) {
		return r.guestSession(ctx, user)
	}
	return &s, err
}

func (r *ChatroomRepository) InviteDirect(ctx context.Context, caller, peer uuid.UUID, mode string) (uuid.UUID, error) {
	var id uuid.UUID
	if caller == peer || (mode != "call" && mode != "screening") {
		return id, ErrDirectUnavailable
	}
	err := pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error {
		// Lock both people in stable order so simultaneous and crossed invitations have one winner.
		if _, err := tx.Exec(ctx, "SELECT id FROM users WHERE id IN ($1,$2) ORDER BY id FOR UPDATE", caller, peer); err != nil {
			return err
		}
		var eligible, busy bool
		err := tx.QueryRow(ctx, `
		SELECT EXISTS (SELECT 1 FROM friendships WHERE user_id=$1 AND friend_id=$2),
		EXISTS (SELECT 1 FROM direct_sessions WHERE
			((caller IN ($1,$2) OR recipient IN ($1,$2)) AND (expires_at IS NULL OR expires_at>now()))
			OR (caller IN ($1,$2) AND mode='screening' AND next_check IS NOT NULL)) OR EXISTS (`+busyGuest+`g.guest IN ($1,$2))`, caller, peer).Scan(&eligible, &busy)
		if err != nil {
			return err
		}
		if !eligible {
			return ErrDirectUnavailable
		}
		if busy {
			return ErrDirectBusy
		}
		id = uuid.New()
		if _, err = tx.Exec(ctx, `INSERT INTO chatrooms(id,name,invite_code,master_id) VALUES($1,'Direct call',$2,$3)`, id, generateInviteCode(), caller); err != nil {
			return err
		}
		if _, err = tx.Exec(ctx, `INSERT INTO chatroom_members(chatroom_id,user_id,role) VALUES($1,$2,'master')`, id, caller); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `INSERT INTO direct_sessions (id,room_id,caller,recipient,mode,next_check)
			VALUES ($1,$1,$2,$3,$4,CASE WHEN $4='screening' THEN now()+interval '90 seconds' END)`, id, caller, peer, mode)
		return err
	})
	return id, err
}

func (r *ChatroomRepository) AcceptDirect(ctx context.Context, user, id uuid.UUID) error {
	return pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error {
		var room uuid.UUID
		err := tx.QueryRow(ctx, `
		SELECT d.room_id FROM direct_sessions d JOIN friendships f ON f.user_id=d.recipient AND f.friend_id=d.caller
		WHERE d.id=$1 AND d.recipient=$2 AND d.room_id IS NOT NULL AND d.expires_at>now()
		FOR UPDATE OF d,f`, id, user).Scan(&room)
		if errors.Is(err, pgx.ErrNoRows) {
			return acceptGuest(ctx, tx, user, id)
		}
		if err != nil {
			return err
		}
		if _, err = tx.Exec(ctx, `INSERT INTO chatroom_members(chatroom_id,user_id,role) VALUES($1,$2,'member')`, room, user); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `UPDATE direct_sessions SET expires_at=NULL,next_check=now()+interval '90 seconds' WHERE id=$1`, id)
		return err
	})
}

// For screenings, expires_at limits the invitation. Keep checking the host's
// presence after a decline or timeout until the host leaves.
func (r *ChatroomRepository) EndDirect(ctx context.Context, user, id uuid.UUID) error {
	_, err := r.pool.Exec(ctx, `WITH departing AS (
    DELETE FROM direct_guests WHERE session_id=$1 AND guest=$2 RETURNING session_id,guest,expires_at
  ), revoked AS (
    DELETE FROM chatroom_members m USING departing g
    WHERE m.chatroom_id=g.session_id AND m.user_id=g.guest AND g.expires_at IS NULL
  ) UPDATE direct_sessions SET expires_at=now(),
		next_check=CASE
			WHEN recipient=$2 AND expires_at IS NOT NULL AND mode='screening' THEN next_check
			WHEN recipient=$2 AND expires_at IS NOT NULL AND mode='call' THEN now()+interval '1 minute'
		END
		WHERE id=$1 AND $2 IN (caller,recipient) AND (expires_at IS NULL OR expires_at>now()
			OR (caller=$2 AND mode='screening' AND next_check IS NOT NULL))`, id, user)
	return err
}

func (r *ChatroomRepository) IsDirect(ctx context.Context, id uuid.UUID) (bool, error) {
	var direct bool
	err := r.pool.QueryRow(ctx, "SELECT EXISTS (SELECT 1 FROM direct_sessions WHERE id=$1)", id).Scan(&direct)
	return direct, err
}

type CheckViewers func(context.Context, string, uuid.UUID, uuid.UUID) (bool, error)
type DeleteMedia func(context.Context, string) error

func (r *ChatroomRepository) SweepDirect(ctx context.Context, present CheckViewers, remove DeleteMedia) error {
	if _, err := r.pool.Exec(ctx, `DELETE FROM direct_sessions WHERE room_id IS NULL AND (
		COALESCE(next_check,expires_at)<=now() OR recipient IS NULL
		OR NOT EXISTS (SELECT 1 FROM friendships WHERE user_id=caller AND friend_id=recipient))`); err != nil {
		return err
	}
	rows, err := r.pool.Query(ctx, `SELECT id FROM direct_sessions WHERE room_id IS NOT NULL AND
		((expires_at<=now() AND (mode='call' OR next_check IS NULL)) OR next_check<=now() OR NOT EXISTS (SELECT 1 FROM friendships WHERE user_id=caller AND friend_id=recipient))`)
	if err != nil {
		return err
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return err
	}
	var failed error
	for _, id := range ids {
		if err := r.reconcileDirect(ctx, id, present, remove); err != nil {
			failed = errors.Join(failed, err)
		}
	}
	return failed
}

func (r *ChatroomRepository) reconcileDirect(ctx context.Context, id uuid.UUID, present CheckViewers, remove DeleteMedia) error {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	return pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error {
		var caller uuid.UUID
		var recipient uuid.NullUUID
		var ended, due bool
		err := tx.QueryRow(ctx, `
		SELECT caller,CASE WHEN mode='screening' AND expires_at IS NOT NULL THEN NULL ELSE recipient END,
		(coalesce(expires_at<=now(),false) AND (mode='call' OR next_check IS NULL)) OR NOT EXISTS
		(SELECT 1 FROM friendships WHERE user_id=caller AND friend_id=recipient),coalesce(next_check<=now(),false)
		FROM direct_sessions WHERE room_id=$1 FOR UPDATE SKIP LOCKED`, id).Scan(&caller, &recipient, &ended, &due)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil || (!ended && !due) {
			return err
		}
		if _, err = tx.Exec(ctx, "SELECT id FROM chatrooms WHERE id=$1 FOR UPDATE", id); err != nil {
			return err
		}
		var call uuid.UUID
		var room string
		err = tx.QueryRow(ctx, `SELECT id,livekit_room FROM calls WHERE chatroom_id=$1 ORDER BY started_at DESC LIMIT 1 FOR UPDATE`, id).Scan(&call, &room)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		if room != "" {
			if !ended {
				connected, err := present(ctx, room, caller, recipient.UUID)
				if err != nil {
					return err
				}
				if connected {
					_, err = tx.Exec(ctx, `UPDATE direct_sessions SET next_check=now()+interval '45 seconds' WHERE id=$1`, id)
					return err
				}
			}
			if r.StopRoomBrowser != nil {
				if err := r.StopRoomBrowser(ctx, call); err != nil {
					return err
				}
			}
			if err := remove(ctx, room); err != nil {
				return err
			}
		}
		// Preserve a decline for the caller without keeping the media room alive.
		if _, err = tx.Exec(ctx, `UPDATE direct_sessions SET room_id=NULL
			WHERE id=$1 AND mode='call' AND expires_at<=now() AND next_check>now()`, id); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, "DELETE FROM chatrooms WHERE id=$1", id)
		return err
	})
}
