package repository

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"shiba/internal/models"
)

var (
	ErrCallNotFound         = errors.New("call not found")
	ErrCallAlreadyActive    = errors.New("chatroom already has an active call")
	ErrNotInCall            = errors.New("user not in call")
	ErrAlreadyInCall        = errors.New("user already in call")
	ErrBrowserAlreadyActive = errors.New("browser already active in call")
	ErrBrowserNotActive     = errors.New("no active browser in call")
)

type CallRepository struct {
	pool *pgxpool.Pool
}

func NewCallRepository(pool *pgxpool.Pool) *CallRepository {
	return &CallRepository{pool: pool}
}

// Call CRUD

func (r *CallRepository) Create(ctx context.Context, call *models.Call) error {
	// Check no active call exists for this chatroom
	var exists bool
	err := r.pool.QueryRow(ctx, `
		SELECT EXISTS(SELECT 1 FROM calls WHERE chatroom_id = $1 AND is_active = true)
	`, call.ChatroomID).Scan(&exists)
	if err != nil {
		return err
	}
	if exists {
		return ErrCallAlreadyActive
	}

	err = r.pool.QueryRow(ctx, `
		INSERT INTO calls (chatroom_id, livekit_room, started_by)
		VALUES ($1, $2, $3)
		RETURNING id, started_at, ended_at, is_active
	`, call.ChatroomID, call.LiveKitRoom, call.StartedBy).Scan(
		&call.ID, &call.StartedAt, &call.EndedAt, &call.IsActive,
	)
	return err
}

func (r *CallRepository) GetByID(ctx context.Context, id uuid.UUID) (*models.Call, error) {
	call := &models.Call{}
	err := r.pool.QueryRow(ctx, `
		SELECT c.id, c.chatroom_id, c.livekit_room, c.started_by, c.started_at, c.ended_at, c.is_active,
		       (SELECT COUNT(*) FROM call_participants WHERE call_id = c.id AND left_at IS NULL) as participant_count
		FROM calls c
		WHERE c.id = $1
	`, id).Scan(
		&call.ID, &call.ChatroomID, &call.LiveKitRoom, &call.StartedBy,
		&call.StartedAt, &call.EndedAt, &call.IsActive, &call.ParticipantCount,
	)

	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrCallNotFound
	}
	if err != nil {
		return nil, err
	}

	return call, nil
}

func (r *CallRepository) GetActiveByID(ctx context.Context, id uuid.UUID) (*models.Call, error) {
	call := &models.Call{}
	err := r.pool.QueryRow(ctx, `
		SELECT c.id, c.chatroom_id, c.livekit_room, c.started_by, c.started_at, c.ended_at, c.is_active,
		       (SELECT COUNT(*) FROM call_participants WHERE call_id = c.id AND left_at IS NULL) as participant_count
		FROM calls c
		WHERE c.id = $1 AND c.is_active = true
	`, id).Scan(
		&call.ID, &call.ChatroomID, &call.LiveKitRoom, &call.StartedBy,
		&call.StartedAt, &call.EndedAt, &call.IsActive, &call.ParticipantCount,
	)

	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrCallNotFound
	}
	if err != nil {
		return nil, err
	}

	return call, nil
}

func (r *CallRepository) GetActiveByChatroomID(ctx context.Context, chatroomID uuid.UUID) (*models.Call, error) {
	call := &models.Call{}
	err := r.pool.QueryRow(ctx, `
		SELECT c.id, c.chatroom_id, c.livekit_room, c.started_by, c.started_at, c.ended_at, c.is_active,
		       (SELECT COUNT(*) FROM call_participants WHERE call_id = c.id AND left_at IS NULL) as participant_count
		FROM calls c
		WHERE c.chatroom_id = $1 AND c.is_active = true
	`, chatroomID).Scan(
		&call.ID, &call.ChatroomID, &call.LiveKitRoom, &call.StartedBy,
		&call.StartedAt, &call.EndedAt, &call.IsActive, &call.ParticipantCount,
	)

	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrCallNotFound
	}
	if err != nil {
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

	// Get browser container if active
	bc, err := r.GetActiveBrowserContainer(ctx, callID)
	if err == nil {
		call.BrowserContainer = bc
	}

	return call, nil
}

func (r *CallRepository) EndCall(ctx context.Context, callID uuid.UUID) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	// Mark all active participants as left
	_, err = tx.Exec(ctx, `
		UPDATE call_participants
		SET left_at = NOW()
		WHERE call_id = $1 AND left_at IS NULL
	`, callID)
	if err != nil {
		return err
	}

	// Stop any active browser container
	_, err = tx.Exec(ctx, `
		UPDATE browser_containers
		SET is_active = false, stopped_at = NOW()
		WHERE call_id = $1 AND is_active = true
	`, callID)
	if err != nil {
		return err
	}

	// End the call
	result, err := tx.Exec(ctx, `
		UPDATE calls
		SET is_active = false, ended_at = NOW()
		WHERE id = $1 AND is_active = true
	`, callID)
	if err != nil {
		return err
	}
	if result.RowsAffected() == 0 {
		return ErrCallNotFound
	}

	return tx.Commit(ctx)
}

// Participant methods

func (r *CallRepository) AddParticipant(ctx context.Context, callID, userID uuid.UUID) (*models.CallParticipant, error) {
	// Check if already in call
	var exists bool
	err := r.pool.QueryRow(ctx, `
		SELECT EXISTS(
			SELECT 1 FROM call_participants
			WHERE call_id = $1 AND user_id = $2 AND left_at IS NULL
		)
	`, callID, userID).Scan(&exists)
	if err != nil {
		return nil, err
	}
	if exists {
		return nil, ErrAlreadyInCall
	}

	participant := &models.CallParticipant{
		CallID: callID,
		UserID: userID,
	}

	err = r.pool.QueryRow(ctx, `
		INSERT INTO call_participants (call_id, user_id)
		VALUES ($1, $2)
		RETURNING id, joined_at, left_at, is_muted
	`, callID, userID).Scan(
		&participant.ID, &participant.JoinedAt, &participant.LeftAt, &participant.IsMuted,
	)
	if err != nil {
		return nil, err
	}

	return participant, nil
}

func (r *CallRepository) RemoveParticipant(ctx context.Context, callID, userID uuid.UUID) error {
	result, err := r.pool.Exec(ctx, `
		UPDATE call_participants
		SET left_at = NOW()
		WHERE call_id = $1 AND user_id = $2 AND left_at IS NULL
	`, callID, userID)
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

func (r *CallRepository) GetActiveParticipants(ctx context.Context, callID uuid.UUID) ([]*models.CallParticipant, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT cp.id, cp.call_id, cp.user_id, cp.joined_at, cp.left_at, cp.is_muted,
		       u.id, u.google_id, u.email, u.display_name, u.avatar_url, u.created_at, u.updated_at
		FROM call_participants cp
		JOIN users u ON u.id = cp.user_id
		WHERE cp.call_id = $1 AND cp.left_at IS NULL
		ORDER BY cp.joined_at
	`, callID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var participants []*models.CallParticipant
	for rows.Next() {
		p := &models.CallParticipant{User: &models.User{}}
		err := rows.Scan(
			&p.ID, &p.CallID, &p.UserID, &p.JoinedAt, &p.LeftAt, &p.IsMuted,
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

// Browser Container methods

func (r *CallRepository) CreateBrowserContainer(ctx context.Context, bc *models.BrowserContainer) error {
	// Check no active browser exists for this call
	var exists bool
	err := r.pool.QueryRow(ctx, `
		SELECT EXISTS(SELECT 1 FROM browser_containers WHERE call_id = $1 AND is_active = true)
	`, bc.CallID).Scan(&exists)
	if err != nil {
		return err
	}
	if exists {
		return ErrBrowserAlreadyActive
	}

	err = r.pool.QueryRow(ctx, `
		INSERT INTO browser_containers (call_id, container_id, livekit_track, started_by)
		VALUES ($1, $2, $3, $4)
		RETURNING id, started_at, stopped_at, is_active
	`, bc.CallID, bc.ContainerID, bc.LiveKitTrack, bc.StartedBy).Scan(
		&bc.ID, &bc.StartedAt, &bc.StoppedAt, &bc.IsActive,
	)
	return err
}

func (r *CallRepository) GetActiveBrowserContainer(ctx context.Context, callID uuid.UUID) (*models.BrowserContainer, error) {
	bc := &models.BrowserContainer{}
	err := r.pool.QueryRow(ctx, `
		SELECT id, call_id, container_id, livekit_track, started_by, started_at, stopped_at, is_active
		FROM browser_containers
		WHERE call_id = $1 AND is_active = true
	`, callID).Scan(
		&bc.ID, &bc.CallID, &bc.ContainerID, &bc.LiveKitTrack,
		&bc.StartedBy, &bc.StartedAt, &bc.StoppedAt, &bc.IsActive,
	)

	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrBrowserNotActive
	}
	if err != nil {
		return nil, err
	}

	return bc, nil
}

func (r *CallRepository) StopBrowserContainer(ctx context.Context, callID uuid.UUID) error {
	result, err := r.pool.Exec(ctx, `
		UPDATE browser_containers
		SET is_active = false, stopped_at = NOW()
		WHERE call_id = $1 AND is_active = true
	`, callID)
	if err != nil {
		return err
	}
	if result.RowsAffected() == 0 {
		return ErrBrowserNotActive
	}
	return nil
}

func (r *CallRepository) GetBrowserContainerByContainerID(ctx context.Context, containerID string) (*models.BrowserContainer, error) {
	bc := &models.BrowserContainer{}
	err := r.pool.QueryRow(ctx, `
		SELECT id, call_id, container_id, livekit_track, started_by, started_at, stopped_at, is_active
		FROM browser_containers
		WHERE container_id = $1
	`, containerID).Scan(
		&bc.ID, &bc.CallID, &bc.ContainerID, &bc.LiveKitTrack,
		&bc.StartedBy, &bc.StartedAt, &bc.StoppedAt, &bc.IsActive,
	)

	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrBrowserNotActive
	}
	if err != nil {
		return nil, err
	}

	return bc, nil
}

// EndActiveCallForChatroom ends any active call in a chatroom (for cleanup)
func (r *CallRepository) EndActiveCallForChatroom(ctx context.Context, chatroomID uuid.UUID) error {
	call, err := r.GetActiveByChatroomID(ctx, chatroomID)
	if err != nil {
		if errors.Is(err, ErrCallNotFound) {
			return nil // No active call, nothing to do
		}
		return err
	}
	return r.EndCall(ctx, call.ID)
}
