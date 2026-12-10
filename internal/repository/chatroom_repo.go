package repository

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"errors"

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
	pool *pgxpool.Pool
}

func NewChatroomRepository(pool *pgxpool.Pool) *ChatroomRepository {
	return &ChatroomRepository{pool: pool}
}

func generateInviteCode() string {
	b := make([]byte, 12)
	rand.Read(b)
	return base64.URLEncoding.EncodeToString(b)[:16]
}

// Chatroom CRUD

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

	// Add creator as master member
	_, err = tx.Exec(ctx, `
		INSERT INTO chatroom_members (chatroom_id, user_id, role)
		VALUES ($1, $2, $3)
	`, chatroom.ID, creatorID, models.RoleMaster)

	if err != nil {
		return err
	}

	return tx.Commit(ctx)
}

func (r *ChatroomRepository) GetByID(ctx context.Context, id uuid.UUID) (*models.Chatroom, error) {
	chatroom := &models.Chatroom{}
	err := r.pool.QueryRow(ctx, `
		SELECT c.id, c.name, c.description, c.icon_url, c.invite_code, c.master_id, c.created_at, c.updated_at,
			   (SELECT COUNT(*) FROM chatroom_members WHERE chatroom_id = c.id AND is_banned = false) as member_count
		FROM chatrooms c
		WHERE c.id = $1
	`, id).Scan(
		&chatroom.ID, &chatroom.Name, &chatroom.Description, &chatroom.IconURL,
		&chatroom.InviteCode, &chatroom.MasterID, &chatroom.CreatedAt, &chatroom.UpdatedAt,
		&chatroom.MemberCount,
	)

	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrChatroomNotFound
	}
	if err != nil {
		return nil, err
	}

	return chatroom, nil
}

func (r *ChatroomRepository) GetByInviteCode(ctx context.Context, code string) (*models.Chatroom, error) {
	chatroom := &models.Chatroom{}
	err := r.pool.QueryRow(ctx, `
		SELECT c.id, c.name, c.description, c.icon_url, c.invite_code, c.master_id, c.created_at, c.updated_at,
			   (SELECT COUNT(*) FROM chatroom_members WHERE chatroom_id = c.id AND is_banned = false) as member_count
		FROM chatrooms c
		WHERE c.invite_code = $1
	`, code).Scan(
		&chatroom.ID, &chatroom.Name, &chatroom.Description, &chatroom.IconURL,
		&chatroom.InviteCode, &chatroom.MasterID, &chatroom.CreatedAt, &chatroom.UpdatedAt,
		&chatroom.MemberCount,
	)

	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrInvalidInviteCode
	}
	if err != nil {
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
		RETURNING id, name, description, icon_url, invite_code, master_id, created_at, updated_at
	`, id, input.Name, input.Description, input.IconURL).Scan(
		&chatroom.ID, &chatroom.Name, &chatroom.Description, &chatroom.IconURL,
		&chatroom.InviteCode, &chatroom.MasterID, &chatroom.CreatedAt, &chatroom.UpdatedAt,
	)

	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrChatroomNotFound
	}
	if err != nil {
		return nil, err
	}

	return chatroom, nil
}

func (r *ChatroomRepository) Delete(ctx context.Context, id uuid.UUID) error {
	result, err := r.pool.Exec(ctx, `DELETE FROM chatrooms WHERE id = $1`, id)
	if err != nil {
		return err
	}
	if result.RowsAffected() == 0 {
		return ErrChatroomNotFound
	}
	return nil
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
		SELECT c.id, c.name, c.description, c.icon_url, c.invite_code, c.master_id, c.created_at, c.updated_at,
		       cm.role,
		       (SELECT COUNT(*) FROM chatroom_members WHERE chatroom_id = c.id AND is_banned = false) as member_count,
		       (SELECT (SELECT COUNT(*) FROM call_participants cp WHERE cp.call_id = active.id AND cp.left_at IS NULL)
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
			&c.InviteCode, &c.MasterID, &c.CreatedAt, &c.UpdatedAt,
			&c.MyRole, &c.MemberCount, &c.ScreeningViewers,
		)
		if err != nil {
			return nil, err
		}
		chatrooms = append(chatrooms, c)
	}

	return chatrooms, rows.Err()
}

// Member Management

func (r *ChatroomRepository) AddMember(ctx context.Context, chatroomID, userID uuid.UUID, role models.MemberRole) error {
	// Check if user is banned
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
	// Cannot change master's role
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
		WHERE chatroom_id = $1 AND user_id = $2 AND is_banned = false
	`, chatroomID, userID, role)

	if err != nil {
		return err
	}
	if result.RowsAffected() == 0 {
		return ErrMemberNotFound
	}

	return nil
}

func (r *ChatroomRepository) RemoveMember(ctx context.Context, chatroomID, userID uuid.UUID) error {
	// Cannot remove master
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
		return ErrCannotRemoveMaster
	}

	result, err := r.pool.Exec(ctx, `
		DELETE FROM chatroom_members WHERE chatroom_id = $1 AND user_id = $2
	`, chatroomID, userID)

	if err != nil {
		return err
	}
	if result.RowsAffected() == 0 {
		return ErrMemberNotFound
	}

	return nil
}

func (r *ChatroomRepository) BanMember(ctx context.Context, chatroomID, userID uuid.UUID) error {
	// Cannot ban master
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
		return ErrCannotRemoveMaster
	}

	result, err := r.pool.Exec(ctx, `
		UPDATE chatroom_members SET is_banned = true, role = 'member'
		WHERE chatroom_id = $1 AND user_id = $2
	`, chatroomID, userID)

	if err != nil {
		return err
	}
	if result.RowsAffected() == 0 {
		return ErrMemberNotFound
	}

	return nil
}

func (r *ChatroomRepository) LeaveChatroom(ctx context.Context, chatroomID, userID uuid.UUID) error {
	// Check role first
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
		DELETE FROM chatroom_members WHERE chatroom_id = $1 AND user_id = $2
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
func (r *ChatroomRepository) TransferMaster(ctx context.Context, chatroomID, newMasterID uuid.UUID) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	// Get current master ID
	var oldMasterID uuid.UUID
	err = tx.QueryRow(ctx, `
		SELECT master_id FROM chatrooms WHERE id = $1
	`, chatroomID).Scan(&oldMasterID)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrChatroomNotFound
	}
	if err != nil {
		return err
	}

	// Verify new master is a member
	var newMasterRole models.MemberRole
	err = tx.QueryRow(ctx, `
		SELECT role FROM chatroom_members
		WHERE chatroom_id = $1 AND user_id = $2 AND is_banned = false
	`, chatroomID, newMasterID).Scan(&newMasterRole)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrMemberNotFound
	}
	if err != nil {
		return err
	}

	// Update chatroom master_id
	_, err = tx.Exec(ctx, `
		UPDATE chatrooms SET master_id = $2 WHERE id = $1
	`, chatroomID, newMasterID)
	if err != nil {
		return err
	}

	// Demote old master to member
	_, err = tx.Exec(ctx, `
		UPDATE chatroom_members SET role = 'member'
		WHERE chatroom_id = $1 AND user_id = $2
	`, chatroomID, oldMasterID)
	if err != nil {
		return err
	}

	// Promote new master
	_, err = tx.Exec(ctx, `
		UPDATE chatroom_members SET role = 'master'
		WHERE chatroom_id = $1 AND user_id = $2
	`, chatroomID, newMasterID)
	if err != nil {
		return err
	}

	return tx.Commit(ctx)
}

// GetNextMasterCandidate finds the next master candidate when master leaves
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
		return nil, nil // No candidate found
	}
	if err != nil {
		return nil, err
	}

	return member, nil
}

// LeaveWithReconciliation handles a user leaving with automatic master succession
func (r *ChatroomRepository) LeaveWithReconciliation(ctx context.Context, chatroomID, userID uuid.UUID) (*models.ReconciliationResult, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	// Get user's role
	var role models.MemberRole
	err = tx.QueryRow(ctx, `
		SELECT role FROM chatroom_members WHERE chatroom_id = $1 AND user_id = $2
	`, chatroomID, userID).Scan(&role)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrMemberNotFound
	}
	if err != nil {
		return nil, err
	}

	// If not master, simple leave
	if role != models.RoleMaster {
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

	// Master is leaving - find next candidate
	var candidateID uuid.UUID
	err = tx.QueryRow(ctx, `
		SELECT user_id FROM chatroom_members
		WHERE chatroom_id = $1 AND user_id != $2 AND is_banned = false
		ORDER BY
			CASE role WHEN 'admin' THEN 1 WHEN 'member' THEN 2 END,
			joined_at ASC
		LIMIT 1
	`, chatroomID, userID).Scan(&candidateID)

	if errors.Is(err, pgx.ErrNoRows) {
		// No candidate - delete the chatroom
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

	// Transfer master to candidate
	_, err = tx.Exec(ctx, `
		UPDATE chatrooms SET master_id = $2 WHERE id = $1
	`, chatroomID, candidateID)
	if err != nil {
		return nil, err
	}

	// Promote candidate to master
	_, err = tx.Exec(ctx, `
		UPDATE chatroom_members SET role = 'master'
		WHERE chatroom_id = $1 AND user_id = $2
	`, chatroomID, candidateID)
	if err != nil {
		return nil, err
	}

	// Remove old master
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
