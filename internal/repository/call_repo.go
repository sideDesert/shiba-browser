package repository

import (
	"context"
	"errors"
	"math/rand/v2"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"shiba/internal/models"
)

var (
	ErrCallNotFound      = errors.New("call not found")
	ErrCallAlreadyActive = errors.New("chatroom already has an active call")
	ErrCallBusy          = errors.New("call is busy")
	ErrStaleAdmission    = errors.New("call admission changed")
	ErrNotInCall         = errors.New("user not in call")
	ErrAlreadyInCall     = errors.New("user already in call")
)

type CallRepository struct {
	pool *pgxpool.Pool
}

func NewCallRepository(pool *pgxpool.Pool) *CallRepository {
	return &CallRepository{pool: pool}
}

func (r *CallRepository) Create(ctx context.Context, call *models.Call) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	// Serialize starts in one chatroom so concurrent hosts receive the same call.
	if _, err = tx.Exec(ctx, "SELECT id FROM chatrooms WHERE id=$1 FOR UPDATE", call.ChatroomID); err != nil {
		return err
	}
	var exists bool
	err = tx.QueryRow(ctx, `
		SELECT EXISTS(SELECT 1 FROM calls WHERE chatroom_id = $1 AND is_active = true)
	`, call.ChatroomID).Scan(&exists)
	if err != nil {
		return err
	}
	if exists {
		return ErrCallAlreadyActive
	}

	err = tx.QueryRow(ctx, `
		INSERT INTO calls (chatroom_id, livekit_room, started_by)
		VALUES ($1, $2, $3)
		RETURNING id, started_at, ended_at, is_active
	`, call.ChatroomID, call.LiveKitRoom, call.StartedBy).Scan(
		&call.ID, &call.StartedAt, &call.EndedAt, &call.IsActive,
	)
	if err != nil {
		return err
	}
	return tx.Commit(ctx)
}

const selectCallFields = `
	SELECT c.id, c.chatroom_id, c.livekit_room, COALESCE(c.started_by, '00000000-0000-0000-0000-000000000000'::uuid), c.started_at, c.ended_at, c.is_active,
	       (SELECT COUNT(*) FROM call_participants WHERE call_id = c.id AND left_at IS NULL) AS participant_count`

const selectCall = selectCallFields + ` FROM calls c `

func (r *CallRepository) GetByID(ctx context.Context, id uuid.UUID) (*models.Call, error) {
	return scanCall(r.pool.QueryRow(ctx, selectCall+"WHERE c.id = $1", id))
}

func (r *CallRepository) GetActiveByID(ctx context.Context, id uuid.UUID) (*models.Call, error) {
	return scanCall(r.pool.QueryRow(ctx, selectCall+"WHERE c.id = $1 AND c.is_active = true", id))
}

func (r *CallRepository) GetActiveByChatroomID(ctx context.Context, chatroomID uuid.UUID) (*models.Call, error) {
	return scanCall(r.pool.QueryRow(ctx, selectCall+"WHERE c.chatroom_id = $1 AND c.is_active = true", chatroomID))
}

func scanCall(row pgx.Row, extra ...any) (*models.Call, error) {
	call := &models.Call{}
	fields := []any{
		&call.ID, &call.ChatroomID, &call.LiveKitRoom, &call.StartedBy,
		&call.StartedAt, &call.EndedAt, &call.IsActive, &call.ParticipantCount,
	}
	if err := row.Scan(append(fields, extra...)...); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrCallNotFound
		}
		return nil, err
	}
	return call, nil
}

func (r *CallRepository) GetCallWithParticipants(ctx context.Context, callID uuid.UUID) (*models.Call, error) {
	call, err := r.GetByID(ctx, callID)
	if err != nil {
		return nil, err
	}

	participants, err := r.GetActiveParticipants(ctx, callID)
	if err != nil {
		return nil, err
	}
	call.Participants = participants

	return call, nil
}

const retireCall = `
	UPDATE calls SET is_active = false, ended_at = NOW()
	WHERE id = $1 AND is_active`

func (r *CallRepository) transition(ctx context.Context, apply func(pgx.Tx) error) error {
	// A worker can hold the call through a seven-second command and two-second rollback.
	// Return the connection between attempts and leave time for the ten-second client.
	until := time.Now().Add(9500 * time.Millisecond)
	if expiry, ok := ctx.Deadline(); ok && expiry.Add(-500*time.Millisecond).Before(until) {
		until = expiry.Add(-500 * time.Millisecond)
	}
	for window := 8 * time.Millisecond; ; window = min(2*window, 500*time.Millisecond) {
		err := pgx.BeginFunc(ctx, r.pool, apply)
		var busy *pgconn.PgError
		if !errors.As(err, &busy) || busy.Code != "55P03" && busy.Code != "40P01" {
			return err
		}
		left := time.Until(until)
		if left <= 0 {
			return ErrCallBusy
		}
		delay := min(left, window/2+rand.N(window/2))
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(delay):
		}
	}
}

func lockClosing(ctx context.Context, tx pgx.Tx, callID uuid.UUID) (string, error) {
	var room string
	err := tx.QueryRow(ctx, `SELECT livekit_room FROM calls WHERE id=$1 AND is_active FOR UPDATE`, callID).Scan(&room)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrCallNotFound
	}
	return room, err
}

func (r *CallRepository) EndCall(ctx context.Context, callID uuid.UUID) error {
	return pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error {
		if _, err := lockClosing(ctx, tx, callID); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, retireCall, callID); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `UPDATE call_participants SET left_at=NOW() WHERE call_id=$1 AND left_at IS NULL`, callID)
		return err
	})
}

const enroll = `
	ON CONFLICT (call_id, user_id) DO UPDATE
	SET left_at = NULL, joined_at = NOW(), is_muted = FALSE, admission_id=NULL
	WHERE call_participants.left_at IS NOT NULL`

const eligible = `
	SELECT c.id FROM calls c
	JOIN users u ON u.id=$2
	JOIN chatroom_members m ON m.chatroom_id=c.chatroom_id
	WHERE c.id=$1 AND c.is_active AND m.user_id=$2 AND m.id=$3 AND m.role=$4 AND NOT m.is_banned`

// Admission records the participant state observed before the media lookup.
// A delayed response must not replace a newer admission for the same user.
type Admission struct {
	ID                    *uuid.UUID
	participant, previous *uuid.UUID
	departed              bool
}

func (r *CallRepository) PrepareAdmission(ctx context.Context, chatroomID, userID uuid.UUID, next *Admission) (*models.Call, error) {
	return scanCall(r.pool.QueryRow(ctx, selectCallFields+`,p.id,p.admission_id,p.left_at IS NOT NULL
    FROM calls c LEFT JOIN call_participants p ON c.id=p.call_id AND p.user_id=$2
    WHERE c.chatroom_id=$1 AND c.is_active`, chatroomID, userID), &next.participant, &next.previous, &next.departed)
}

func (r *CallRepository) AdmitParticipant(ctx context.Context, callID uuid.UUID, member *models.ChatroomMember, next Admission) ([]*models.CallParticipant, error) {
	var participants []*models.CallParticipant
	locks := ` FOR KEY SHARE OF c,m,u NOWAIT`
	args := []any{callID, member.UserID, member.ID, member.Role}
	var write string
	switch {
	case next.participant == nil:
		args = append(args, next.ID)
		write = `INSERT INTO call_participants(call_id,user_id,admission_id)
      SELECT id,$2,$5 FROM allowed ON CONFLICT(call_id,user_id) DO NOTHING RETURNING 1`
	case next.ID == nil && next.previous == nil && !next.departed:
		args = append(args, next.participant)
		write = `SELECT 1 FROM allowed a JOIN call_participants p ON p.call_id=a.id
      WHERE p.user_id=$2 AND p.id=$5 AND p.left_at IS NULL AND p.admission_id IS NULL`
	default:
		locks = ` FOR KEY SHARE OF c,m NOWAIT FOR SHARE OF u NOWAIT`
		args = append(args, next.participant, next.previous, next.departed, next.ID)
		write = `UPDATE call_participants p SET left_at=NULL,admission_id=$8,
      joined_at=CASE WHEN p.left_at IS NULL THEN p.joined_at ELSE NOW() END,
      is_muted=CASE WHEN p.left_at IS NULL THEN p.is_muted ELSE FALSE END
      FROM allowed a WHERE p.call_id=a.id AND p.user_id=$2 AND p.id=$5
      AND p.admission_id IS NOT DISTINCT FROM $6::uuid AND (p.left_at IS NOT NULL)=$7 RETURNING 1`
	}
	err := r.transition(ctx, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, eligible+locks, args[:4]...).Scan(nil); err != nil {
			return err
		}
		var admitted bool
		err := tx.QueryRow(ctx, `WITH allowed AS (`+eligible+`), admitted AS (`+write+`)
      SELECT EXISTS(SELECT FROM admitted) FROM allowed`, args...).Scan(&admitted)
		if err != nil {
			return err
		}
		if !admitted && next.participant == nil && next.ID == nil {
			err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT FROM call_participants
        WHERE call_id=$1 AND user_id=$2 AND admission_id IS NULL AND left_at IS NULL)`, callID, member.UserID).Scan(&admitted)
			if err != nil {
				return err
			}
		}
		if !admitted {
			return ErrStaleAdmission
		}
		participants, err = readParticipants(tx.Query(ctx, activeParticipants, callID))
		return err
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrCallNotFound
	}
	return participants, err
}

const releaseParticipant = `
	UPDATE call_participants SET left_at = NOW()
	WHERE call_id = $1 AND user_id = $2 AND left_at IS NULL`

type Departure struct {
	UserID      uuid.UUID
	AdmissionID *uuid.UUID
	Moderated   bool
}

// CloseIfEmpty serializes retirement with admission. Only the transaction
// that retires the call receives a room to clean up after commit.
func (r *CallRepository) CloseIfEmpty(ctx context.Context, callID uuid.UUID, departing *Departure) (string, error) {
	var room string
	err := r.transition(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, "SET LOCAL lock_timeout = '15ms'"); err != nil {
			return err
		}
		var err error
		room, err = lockClosing(ctx, tx, callID)
		if err != nil {
			return err
		}
		if departing != nil {
			removed, err := tx.Exec(ctx, releaseParticipant+` AND ($4 OR admission_id IS NOT DISTINCT FROM $3::uuid)`, callID, departing.UserID, departing.AdmissionID, departing.Moderated)
			if err != nil {
				return err
			}
			if removed.RowsAffected() == 0 {
				if !departing.Moderated {
					var active bool
					if err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT FROM call_participants WHERE call_id=$1 AND user_id=$2 AND left_at IS NULL)`, callID, departing.UserID).Scan(&active); err != nil {
						return err
					}
					if active || departing.AdmissionID != nil {
						return ErrStaleAdmission
					}
				}
				return ErrNotInCall
			}
		}
		closed, err := tx.Exec(ctx, retireCall+`
			AND NOT EXISTS (SELECT 1 FROM call_participants WHERE call_id=$1 AND left_at IS NULL)`, callID)
		if closed.RowsAffected() == 0 {
			room = ""
		}
		return err
	})
	return room, err
}

func (r *CallRepository) AddParticipant(ctx context.Context, callID, userID uuid.UUID) (*models.CallParticipant, error) {
	participant := &models.CallParticipant{
		CallID: callID,
		UserID: userID,
	}

	err := r.pool.QueryRow(ctx, `
		INSERT INTO call_participants (call_id, user_id)
		SELECT id, $2 FROM calls WHERE id=$1 AND is_active FOR KEY SHARE`+enroll+`
		RETURNING id, joined_at, left_at, is_muted
	`, callID, userID).Scan(
		&participant.ID, &participant.JoinedAt, &participant.LeftAt, &participant.IsMuted,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		if _, missing := r.GetActiveByID(ctx, callID); missing != nil {
			return nil, missing
		}
		return nil, ErrAlreadyInCall
	}
	if err != nil {
		return nil, err
	}

	return participant, nil
}

func (r *CallRepository) RemoveParticipant(ctx context.Context, callID, userID uuid.UUID) error {
	result, err := r.pool.Exec(ctx, releaseParticipant, callID, userID)
	if err != nil {
		return err
	}
	if result.RowsAffected() == 0 {
		return ErrNotInCall
	}
	return nil
}

func (r *CallRepository) GetParticipant(ctx context.Context, callID, userID uuid.UUID) (*models.CallParticipant, error) {
	participant := &models.CallParticipant{}
	err := r.pool.QueryRow(ctx, `
		SELECT id, call_id, user_id, joined_at, left_at, is_muted
		FROM call_participants
		WHERE call_id = $1 AND user_id = $2 AND left_at IS NULL
	`, callID, userID).Scan(
		&participant.ID, &participant.CallID, &participant.UserID,
		&participant.JoinedAt, &participant.LeftAt, &participant.IsMuted,
	)

	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotInCall
	}
	if err != nil {
		return nil, err
	}

	return participant, nil
}

const activeParticipants = `
		SELECT cp.id, cp.call_id, cp.user_id, cp.joined_at, cp.left_at, cp.is_muted, md5(cp.id::text || '-' || cp.xmin::text),
		       u.id, u.google_id, u.email, u.display_name, u.avatar_url, u.created_at, u.updated_at
		FROM call_participants cp
		JOIN users u ON u.id = cp.user_id
		WHERE cp.call_id = $1 AND cp.left_at IS NULL
		ORDER BY cp.joined_at
	`

func (r *CallRepository) GetActiveParticipants(ctx context.Context, callID uuid.UUID) ([]*models.CallParticipant, error) {
	return readParticipants(r.pool.Query(ctx, activeParticipants, callID))
}

func readParticipants(rows pgx.Rows, err error) ([]*models.CallParticipant, error) {
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var participants []*models.CallParticipant
	for rows.Next() {
		p := &models.CallParticipant{User: &models.User{}}
		err := rows.Scan(
			&p.ID, &p.CallID, &p.UserID, &p.JoinedAt, &p.LeftAt, &p.IsMuted, &p.BrowserRevision,
			&p.User.ID, &p.User.GoogleID, &p.User.Email,
			&p.User.DisplayName, &p.User.AvatarURL,
			&p.User.CreatedAt, &p.User.UpdatedAt,
		)
		if err != nil {
			return nil, err
		}
		participants = append(participants, p)
	}

	return participants, rows.Err()
}

func (r *CallRepository) GetActiveParticipantCount(ctx context.Context, callID uuid.UUID) (int, error) {
	var count int
	err := r.pool.QueryRow(ctx, `
		SELECT COUNT(*) FROM call_participants
		WHERE call_id = $1 AND left_at IS NULL
	`, callID).Scan(&count)
	return count, err
}

func (r *CallRepository) SetParticipantMuted(ctx context.Context, callID, userID uuid.UUID, muted bool) error {
	result, err := r.pool.Exec(ctx, `
		UPDATE call_participants
		SET is_muted = $3
		WHERE call_id = $1 AND user_id = $2 AND left_at IS NULL
	`, callID, userID, muted)
	if err != nil {
		return err
	}
	if result.RowsAffected() == 0 {
		return ErrNotInCall
	}
	return nil
}

func (r *CallRepository) IsUserInCall(ctx context.Context, callID, userID uuid.UUID) (bool, error) {
	var exists bool
	err := r.pool.QueryRow(ctx, `
		SELECT EXISTS(
			SELECT 1 FROM call_participants
			WHERE call_id = $1 AND user_id = $2 AND left_at IS NULL
		)
	`, callID, userID).Scan(&exists)
	return exists, err
}

// EndActiveCallForChatroom ends any active call in a chatroom (for cleanup)
func (r *CallRepository) EndActiveCallForChatroom(ctx context.Context, chatroomID uuid.UUID) error {
	call, err := r.GetActiveByChatroomID(ctx, chatroomID)
	if err != nil {
		if errors.Is(err, ErrCallNotFound) {
			return nil
		}
		return err
	}
	return r.EndCall(ctx, call.ID)
}
