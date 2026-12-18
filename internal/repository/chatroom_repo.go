package repository

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"log/slog"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"shiba/internal/models"
)

var (
	ErrChatroomNotFound   = errors.New("chatroom not found")
	ErrMemberNotFound     = errors.New("member not found")
	ErrAlreadyMember      = errors.New("already a member")
	ErrUserBanned         = errors.New("user is banned from this chatroom")
	ErrInvalidInviteCode  = errors.New("invalid invite code")
	ErrCannotRemoveMaster = errors.New("cannot remove or demote the master")
	ErrCannotLeaveMaster  = errors.New("master cannot leave, transfer ownership first")
	ErrInsufficientRole   = errors.New("insufficient permissions")
)

type ChatroomRepository struct {
	// Registered at startup. Runs after authorization while the room row is locked.
	BeforeOwnerChange func(context.Context, uuid.UUID, uuid.UUID, string, bool) error
	pool              *pgxpool.Pool
}

func NewChatroomRepository(pool *pgxpool.Pool) *ChatroomRepository {
	return &ChatroomRepository{pool: pool}
}

func generateInviteCode() string {
	b := make([]byte, 12)
	rand.Read(b)
	return base64.URLEncoding.EncodeToString(b)[:16]
}

func (r *ChatroomRepository) Create(ctx context.Context, chatroom *models.Chatroom, creatorID uuid.UUID) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	chatroom.InviteCode = generateInviteCode()
	chatroom.MasterID = creatorID

	err = tx.QueryRow(ctx, `
		INSERT INTO chatrooms (name, description, icon_url, invite_code, master_id)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING id, created_at, updated_at
	`, chatroom.Name, chatroom.Description, chatroom.IconURL, chatroom.InviteCode, chatroom.MasterID).
		Scan(&chatroom.ID, &chatroom.CreatedAt, &chatroom.UpdatedAt)

	if err != nil {
		return err
	}

	_, err = tx.Exec(ctx, `
		INSERT INTO chatroom_members (chatroom_id, user_id, role)
		VALUES ($1, $2, $3)
	`, chatroom.ID, creatorID, models.RoleMaster)

	if err != nil {
		return err
	}

	return tx.Commit(ctx)
}

const selectRoom = `
	SELECT c.id, c.name, c.description, c.icon_url, c.master_id, c.created_at, c.updated_at,
	       (SELECT COUNT(*) FROM chatroom_members WHERE chatroom_id = c.id AND is_banned = false) AS member_count
	FROM chatrooms c
`

func (r *ChatroomRepository) GetByID(ctx context.Context, id uuid.UUID) (*models.Chatroom, error) {
	return scanRoom(r.pool.QueryRow(ctx, selectRoom+"WHERE c.id = $1", id), ErrChatroomNotFound)
}

func (r *ChatroomRepository) GetByInviteCode(ctx context.Context, code string) (*models.Chatroom, error) {
	return scanRoom(r.pool.QueryRow(ctx, selectRoom+"WHERE c.invite_code = $1", code), ErrInvalidInviteCode)
}

func scanRoom(row pgx.Row, notFound error) (*models.Chatroom, error) {
	chatroom := &models.Chatroom{}
	if err := row.Scan(
		&chatroom.ID, &chatroom.Name, &chatroom.Description, &chatroom.IconURL,
		&chatroom.MasterID, &chatroom.CreatedAt, &chatroom.UpdatedAt,
		&chatroom.MemberCount,
	); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, notFound
		}
		return nil, err
	}
	return chatroom, nil
}

func (r *ChatroomRepository) Update(ctx context.Context, id uuid.UUID, input *models.UpdateChatroomInput) (*models.Chatroom, error) {
	chatroom := &models.Chatroom{}
	err := r.pool.QueryRow(ctx, `
		UPDATE chatrooms
		SET name = COALESCE($2, name),
		    description = COALESCE($3, description),
		    icon_url = COALESCE($4, icon_url)
		WHERE id = $1
		RETURNING id, name, description, icon_url, master_id, created_at, updated_at
	`, id, input.Name, input.Description, input.IconURL).Scan(
		&chatroom.ID, &chatroom.Name, &chatroom.Description, &chatroom.IconURL,
		&chatroom.MasterID, &chatroom.CreatedAt, &chatroom.UpdatedAt,
	)

	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrChatroomNotFound
	}
	if err != nil {
		return nil, err
	}

	return chatroom, nil
}

func (r *ChatroomRepository) Delete(ctx context.Context, id, actorID uuid.UUID) error {
	return pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error {
		var locked uuid.UUID
		err := tx.QueryRow(ctx, "SELECT id FROM chatrooms WHERE id=$1 AND master_id=$2 FOR UPDATE", id, actorID).Scan(&locked)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrChatroomNotFound
		}
		if err != nil {
			return err
		}
		if err := r.stopOwnerBrowser(ctx, tx, id, actorID, true); err != nil {
			return err
		}
		result, err := tx.Exec(ctx, `DELETE FROM chatrooms WHERE id = $1 AND master_id = $2`, id, actorID)
		if err != nil {
			return err
		}
		if result.RowsAffected() == 0 {
			return ErrChatroomNotFound
		}
		return nil
	})
}

func (r *ChatroomRepository) stopOwnerBrowser(ctx context.Context, tx pgx.Tx, roomID, owner uuid.UUID, leaving bool) error {
	if r.BeforeOwnerChange == nil {
		return nil
	}
	var callID uuid.UUID
	var room string
	err := tx.QueryRow(ctx, "SELECT id,livekit_room FROM calls WHERE chatroom_id=$1 AND is_active", roomID).Scan(&callID, &room)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	return r.BeforeOwnerChange(ctx, owner, callID, room, leaving)
}

func (r *ChatroomRepository) GetInviteCode(ctx context.Context, roomID, userID uuid.UUID) (string, error) {
	var code string
	err := r.pool.QueryRow(ctx, `
		SELECT c.invite_code
		FROM chatrooms c
		JOIN chatroom_members m ON m.chatroom_id = c.id
		WHERE c.id = $1 AND m.user_id = $2
		  AND m.role IN ('master', 'admin') AND NOT m.is_banned
	`, roomID, userID).Scan(&code)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrInsufficientRole
	}
	return code, err
}

func (r *ChatroomRepository) RegenerateInviteCode(ctx context.Context, id uuid.UUID) (string, error) {
	newCode := generateInviteCode()
	result, err := r.pool.Exec(ctx, `
		UPDATE chatrooms SET invite_code = $2 WHERE id = $1
	`, id, newCode)

	if err != nil {
		return "", err
	}
	if result.RowsAffected() == 0 {
		return "", ErrChatroomNotFound
	}

	return newCode, nil
}

func (r *ChatroomRepository) GetUserChatrooms(ctx context.Context, userID uuid.UUID) ([]*models.Chatroom, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT c.id, c.name, c.description, c.icon_url, c.master_id, c.created_at, c.updated_at,
		       cm.role,
		       (SELECT COUNT(*) FROM chatroom_members WHERE chatroom_id = c.id AND is_banned = false) as member_count,
		       (SELECT active.livekit_room
		        FROM calls active WHERE active.chatroom_id = c.id AND active.is_active = true
		        ORDER BY active.started_at DESC, active.id DESC LIMIT 1)
		FROM chatrooms c
		JOIN chatroom_members cm ON cm.chatroom_id = c.id
		WHERE cm.user_id = $1 AND cm.is_banned = false
		ORDER BY c.name
	`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var chatrooms []*models.Chatroom
	for rows.Next() {
		c := &models.Chatroom{}
		err := rows.Scan(
			&c.ID, &c.Name, &c.Description, &c.IconURL,
			&c.MasterID, &c.CreatedAt, &c.UpdatedAt,
			&c.MyRole, &c.MemberCount, &c.LiveKitRoom,
		)
		if err != nil {
			return nil, err
		}
		chatrooms = append(chatrooms, c)
	}

	return chatrooms, rows.Err()
}

func (r *ChatroomRepository) AddMember(ctx context.Context, chatroomID, userID uuid.UUID, role models.MemberRole) error {
	var isBanned bool
	err := r.pool.QueryRow(ctx, `
		SELECT is_banned FROM chatroom_members
		WHERE chatroom_id = $1 AND user_id = $2
	`, chatroomID, userID).Scan(&isBanned)

	if err == nil {
		if isBanned {
			return ErrUserBanned
		}
		return ErrAlreadyMember
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return err
	}

	_, err = r.pool.Exec(ctx, `
		INSERT INTO chatroom_members (chatroom_id, user_id, role)
		VALUES ($1, $2, $3)
	`, chatroomID, userID, role)

	return err
}

func (r *ChatroomRepository) AddFriends(ctx context.Context, roomID, actorID uuid.UUID, friendIDs []uuid.UUID) (int, error) {
	var allowed bool
	var added int
	err := r.pool.QueryRow(ctx, `
		WITH manager AS (
			SELECT user_id FROM chatroom_members
			WHERE chatroom_id = $1 AND user_id = $2 AND NOT is_banned AND role IN ('master', 'admin')
		), added AS (
			INSERT INTO chatroom_members (chatroom_id, user_id, role)
			SELECT $1, f.friend_id, 'member'
			FROM manager m JOIN friendships f ON f.user_id = m.user_id
			WHERE f.friend_id = ANY($3::uuid[])
			ON CONFLICT (chatroom_id, user_id) DO NOTHING
			RETURNING user_id
		)
		SELECT EXISTS (SELECT 1 FROM manager), COUNT(*) FROM added
	`, roomID, actorID, friendIDs).Scan(&allowed, &added)
	if err == nil && !allowed {
		return 0, ErrInsufficientRole
	}
	return added, err
}

func (r *ChatroomRepository) GetMember(ctx context.Context, chatroomID, userID uuid.UUID) (*models.ChatroomMember, error) {
	member := &models.ChatroomMember{}
	err := r.pool.QueryRow(ctx, `
		SELECT id, chatroom_id, user_id, role, is_banned, joined_at
		FROM chatroom_members
		WHERE chatroom_id = $1 AND user_id = $2
	`, chatroomID, userID).Scan(
		&member.ID, &member.ChatroomID, &member.UserID,
		&member.Role, &member.IsBanned, &member.JoinedAt,
	)

	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrMemberNotFound
	}
	if err != nil {
		return nil, err
	}

	return member, nil
}

func (r *ChatroomRepository) GetMembers(ctx context.Context, chatroomID uuid.UUID) ([]*models.ChatroomMember, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT cm.id, cm.chatroom_id, cm.user_id, cm.role, cm.is_banned, cm.joined_at,
		       u.id, u.google_id, u.email, u.display_name, u.avatar_url, u.created_at, u.updated_at
		FROM chatroom_members cm
		JOIN users u ON u.id = cm.user_id
		WHERE cm.chatroom_id = $1 AND cm.is_banned = false
		ORDER BY
			CASE cm.role
				WHEN 'master' THEN 1
				WHEN 'admin' THEN 2
				ELSE 3
			END,
			u.display_name
	`, chatroomID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var members []*models.ChatroomMember
	for rows.Next() {
		m := &models.ChatroomMember{User: &models.User{}}
		err := rows.Scan(
			&m.ID, &m.ChatroomID, &m.UserID, &m.Role, &m.IsBanned, &m.JoinedAt,
			&m.User.ID, &m.User.GoogleID, &m.User.Email,
			&m.User.DisplayName, &m.User.AvatarURL,
			&m.User.CreatedAt, &m.User.UpdatedAt,
		)
		if err != nil {
			return nil, err
		}
		members = append(members, m)
	}

	return members, rows.Err()
}

func (r *ChatroomRepository) UpdateMemberRole(ctx context.Context, chatroomID, userID uuid.UUID, role models.MemberRole) error {
	var currentRole models.MemberRole
	err := r.pool.QueryRow(ctx, `
		SELECT role FROM chatroom_members WHERE chatroom_id = $1 AND user_id = $2
	`, chatroomID, userID).Scan(&currentRole)

	if errors.Is(err, pgx.ErrNoRows) {
		return ErrMemberNotFound
	}
	if err != nil {
		return err
	}

	if currentRole == models.RoleMaster {
		return ErrCannotRemoveMaster
	}

	result, err := r.pool.Exec(ctx, `
		UPDATE chatroom_members SET role = $3
		WHERE chatroom_id = $1 AND user_id = $2 AND is_banned = false AND role <> 'master'
	`, chatroomID, userID, role)

	if err != nil {
		return err
	}
	if result.RowsAffected() == 0 {
		return ErrMemberNotFound
	}

	return nil
}

type DisconnectViewer func(context.Context, string, uuid.UUID) error

func (r *ChatroomRepository) RemoveMember(ctx context.Context, chatroomID, userID uuid.UUID, disconnect DisconnectViewer) error {
	return r.revokeMember(ctx, chatroomID, userID, disconnect, `
		DELETE FROM chatroom_members WHERE chatroom_id = $1 AND user_id = $2
	`)
}

func (r *ChatroomRepository) BanMember(ctx context.Context, chatroomID, userID uuid.UUID, disconnect DisconnectViewer) error {
	return r.revokeMember(ctx, chatroomID, userID, disconnect, `
		UPDATE chatroom_members SET is_banned = true, role = 'member'
		WHERE chatroom_id = $1 AND user_id = $2
	`)
}

func (r *ChatroomRepository) revokeMember(ctx context.Context, chatroomID, userID uuid.UUID, disconnect DisconnectViewer, mutation string) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var role models.MemberRole
	err = tx.QueryRow(ctx, `
		SELECT role FROM chatroom_members WHERE chatroom_id = $1 AND user_id = $2 FOR UPDATE
	`, chatroomID, userID).Scan(&role)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrMemberNotFound
	}
	if err != nil {
		return err
	}
	if role == models.RoleMaster {
		return ErrCannotRemoveMaster
	}

	if _, err = tx.Exec(ctx, mutation, chatroomID, userID); err != nil {
		return err
	}

	var callID uuid.UUID
	var room string
	err = tx.QueryRow(ctx, `
		SELECT id, livekit_room FROM calls WHERE chatroom_id = $1 AND is_active
	`, chatroomID).Scan(&callID, &room)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return err
	}
	if err == nil {
		_, err = tx.Exec(ctx, `
			UPDATE call_participants SET left_at = NOW()
			WHERE call_id = $1 AND user_id = $2 AND left_at IS NULL
		`, callID, userID)
		if err != nil {
			return err
		}
		// A stale or missing admission row cannot tell us whether LiveKit is connected.
		if disconnect == nil {
			return errors.New("screening disconnect unavailable")
		}
		if err = disconnect(ctx, room, userID); err != nil {
			return err
		}
	}

	if err = tx.Commit(ctx); err != nil {
		slog.Error("failed to commit member removal", "chatroom", chatroomID, "user", userID, "error", err)
		return err
	}
	return nil
}

func (r *ChatroomRepository) LeaveChatroom(ctx context.Context, chatroomID, userID uuid.UUID) error {
	var role models.MemberRole
	err := r.pool.QueryRow(ctx, `
		SELECT role FROM chatroom_members WHERE chatroom_id = $1 AND user_id = $2
	`, chatroomID, userID).Scan(&role)

	if errors.Is(err, pgx.ErrNoRows) {
		return ErrMemberNotFound
	}
	if err != nil {
		return err
	}

	if role == models.RoleMaster {
		return ErrCannotLeaveMaster
	}

	result, err := r.pool.Exec(ctx, `
		DELETE FROM chatroom_members WHERE chatroom_id = $1 AND user_id = $2 AND role <> 'master'
	`, chatroomID, userID)

	if err != nil {
		return err
	}
	if result.RowsAffected() == 0 {
		return ErrMemberNotFound
	}

	return nil
}

func (r *ChatroomRepository) IsMember(ctx context.Context, chatroomID, userID uuid.UUID) (bool, error) {
	var exists bool
	err := r.pool.QueryRow(ctx, `
		SELECT EXISTS(
			SELECT 1 FROM chatroom_members
			WHERE chatroom_id = $1 AND user_id = $2 AND is_banned = false
		)
	`, chatroomID, userID).Scan(&exists)
	return exists, err
}

// TransferMaster atomically transfers ownership to a new member
func (r *ChatroomRepository) TransferMaster(ctx context.Context, chatroomID, newMasterID, actorID uuid.UUID) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var oldMasterID uuid.UUID
	err = tx.QueryRow(ctx, `
		SELECT master_id FROM chatrooms WHERE id = $1 FOR UPDATE
	`, chatroomID).Scan(&oldMasterID)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrChatroomNotFound
	}
	if err != nil {
		return err
	}

	if oldMasterID != actorID {
		return ErrInsufficientRole
	}

	var candidate uuid.UUID
	err = tx.QueryRow(ctx, `
		SELECT user_id FROM chatroom_members
		WHERE chatroom_id = $1 AND user_id = $2 AND is_banned = false FOR UPDATE
	`, chatroomID, newMasterID).Scan(&candidate)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrMemberNotFound
	}
	if err != nil {
		return err
	}

	if err := r.stopOwnerBrowser(ctx, tx, chatroomID, actorID, false); err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `
		UPDATE chatrooms SET master_id = $2 WHERE id = $1
	`, chatroomID, newMasterID)
	if err != nil {
		return err
	}

	_, err = tx.Exec(ctx, `
		UPDATE chatroom_members SET role = 'member'
		WHERE chatroom_id = $1 AND user_id = $2
	`, chatroomID, oldMasterID)
	if err != nil {
		return err
	}

	_, err = tx.Exec(ctx, `
		UPDATE chatroom_members SET role = 'master'
		WHERE chatroom_id = $1 AND user_id = $2
	`, chatroomID, newMasterID)
	if err != nil {
		return err
	}

	return tx.Commit(ctx)
}

// Priority: earliest admin by joined_at, then earliest member by joined_at
func (r *ChatroomRepository) GetNextMasterCandidate(ctx context.Context, chatroomID, excludeUserID uuid.UUID) (*models.ChatroomMember, error) {
	member := &models.ChatroomMember{User: &models.User{}}
	err := r.pool.QueryRow(ctx, `
		SELECT cm.id, cm.chatroom_id, cm.user_id, cm.role, cm.is_banned, cm.joined_at,
		       u.id, u.google_id, u.email, u.display_name, u.avatar_url, u.created_at, u.updated_at
		FROM chatroom_members cm
		JOIN users u ON u.id = cm.user_id
		WHERE cm.chatroom_id = $1 AND cm.user_id != $2 AND cm.is_banned = false
		ORDER BY
			CASE cm.role WHEN 'admin' THEN 1 WHEN 'member' THEN 2 END,
			cm.joined_at ASC
		LIMIT 1
	`, chatroomID, excludeUserID).Scan(
		&member.ID, &member.ChatroomID, &member.UserID, &member.Role, &member.IsBanned, &member.JoinedAt,
		&member.User.ID, &member.User.GoogleID, &member.User.Email,
		&member.User.DisplayName, &member.User.AvatarURL,
		&member.User.CreatedAt, &member.User.UpdatedAt,
	)

	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}

	return member, nil
}

// LeaveWithReconciliation handles a user leaving with automatic master succession
func (r *ChatroomRepository) LeaveWithReconciliation(ctx context.Context, chatroomID, userID uuid.UUID) (*models.ReconciliationResult, error) {
	return r.leaveWithReconciliation(ctx, chatroomID, userID, nil)
}

func (r *ChatroomRepository) LeaveWithHost(ctx context.Context, chatroomID, userID, newHostID uuid.UUID) (*models.ReconciliationResult, error) {
	return r.leaveWithReconciliation(ctx, chatroomID, userID, &newHostID)
}

func (r *ChatroomRepository) leaveWithReconciliation(ctx context.Context, chatroomID, userID uuid.UUID, newHostID *uuid.UUID) (*models.ReconciliationResult, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	// Lock the group before its members so transfer, departure and deletion serialize.
	var lockedRoom uuid.UUID
	err = tx.QueryRow(ctx, `SELECT id FROM chatrooms WHERE id = $1 FOR UPDATE`, chatroomID).Scan(&lockedRoom)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrMemberNotFound
	}
	if err != nil {
		return nil, err
	}

	var role models.MemberRole
	var banned bool
	err = tx.QueryRow(ctx, `
		SELECT role, is_banned FROM chatroom_members WHERE chatroom_id = $1 AND user_id = $2 FOR UPDATE
	`, chatroomID, userID).Scan(&role, &banned)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrMemberNotFound
	}
	if err != nil {
		return nil, err
	}

	if banned {
		return nil, ErrUserBanned
	}
	if role != models.RoleMaster {
		if newHostID != nil && *newHostID != uuid.Nil {
			return nil, ErrInsufficientRole
		}
		_, err = tx.Exec(ctx, `
			DELETE FROM chatroom_members WHERE chatroom_id = $1 AND user_id = $2
		`, chatroomID, userID)
		if err != nil {
			return nil, err
		}
		if err := tx.Commit(ctx); err != nil {
			return nil, err
		}
		return &models.ReconciliationResult{Action: "left"}, nil
	}

	var candidateID uuid.UUID
	if newHostID == nil {
		err = tx.QueryRow(ctx, `
			SELECT user_id FROM chatroom_members
			WHERE chatroom_id = $1 AND user_id != $2 AND is_banned = false
			ORDER BY CASE role WHEN 'admin' THEN 1 WHEN 'member' THEN 2 END, joined_at ASC
			LIMIT 1 FOR UPDATE
		`, chatroomID, userID).Scan(&candidateID)
	} else {
		if *newHostID == uuid.Nil || *newHostID == userID {
			return nil, ErrCannotLeaveMaster
		}
		err = tx.QueryRow(ctx, `
			SELECT user_id FROM chatroom_members
			WHERE chatroom_id = $1 AND user_id = $2 AND is_banned = false FOR UPDATE
		`, chatroomID, *newHostID).Scan(&candidateID)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrMemberNotFound
		}
	}

	if err == nil || errors.Is(err, pgx.ErrNoRows) {
		if stopErr := r.stopOwnerBrowser(ctx, tx, chatroomID, userID, true); stopErr != nil {
			return nil, stopErr
		}
	}
	if errors.Is(err, pgx.ErrNoRows) {
		_, err = tx.Exec(ctx, `DELETE FROM chatrooms WHERE id = $1`, chatroomID)
		if err != nil {
			return nil, err
		}
		if err := tx.Commit(ctx); err != nil {
			return nil, err
		}
		return &models.ReconciliationResult{Action: "deleted"}, nil
	}
	if err != nil {
		return nil, err
	}

	_, err = tx.Exec(ctx, `
		UPDATE chatrooms SET master_id = $2 WHERE id = $1
	`, chatroomID, candidateID)
	if err != nil {
		return nil, err
	}

	_, err = tx.Exec(ctx, `
		UPDATE chatroom_members SET role = 'master'
		WHERE chatroom_id = $1 AND user_id = $2
	`, chatroomID, candidateID)
	if err != nil {
		return nil, err
	}

	_, err = tx.Exec(ctx, `
		DELETE FROM chatroom_members WHERE chatroom_id = $1 AND user_id = $2
	`, chatroomID, userID)
	if err != nil {
		return nil, err
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}

	return &models.ReconciliationResult{
		Action:      "transferred",
		NewMasterID: &candidateID,
	}, nil
}

// GetMemberCount returns the count of non-banned members
func (r *ChatroomRepository) GetMemberCount(ctx context.Context, chatroomID uuid.UUID) (int, error) {
	var count int
	err := r.pool.QueryRow(ctx, `
		SELECT COUNT(*) FROM chatroom_members
		WHERE chatroom_id = $1 AND is_banned = false
	`, chatroomID).Scan(&count)
	return count, err
}

// A membership can change after a WebSocket has subscribed.
func (r *ChatroomRepository) ActiveMemberIDs(ctx context.Context, room uuid.UUID) (map[uuid.UUID]bool, error) {
	rows, err := r.pool.Query(ctx, "SELECT user_id FROM chatroom_members WHERE chatroom_id=$1 AND NOT is_banned", room)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	members := make(map[uuid.UUID]bool)
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		members[id] = true
	}
	return members, rows.Err()
}
