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
	ErrFriendRequestNotFound = errors.New("friend request not found")
	ErrFriendshipNotFound    = errors.New("friendship not found")
	ErrAlreadyFriends        = errors.New("already friends")
	ErrRequestAlreadyExists  = errors.New("friend request already exists")
	ErrCannotFriendSelf      = errors.New("cannot send friend request to yourself")
)

type FriendshipRepository struct {
	pool *pgxpool.Pool
}

func NewFriendshipRepository(pool *pgxpool.Pool) *FriendshipRepository {
	return &FriendshipRepository{pool: pool}
}

func (r *FriendshipRepository) CreateFriendRequest(ctx context.Context, fromUserID, toUserID uuid.UUID) (*models.FriendRequest, error) {
	if fromUserID == toUserID {
		return nil, ErrCannotFriendSelf
	}

	var exists bool
	err := r.pool.QueryRow(ctx, `
		SELECT EXISTS(
			SELECT 1 FROM friendships
			WHERE user_id = $1 AND friend_id = $2
		)
	`, fromUserID, toUserID).Scan(&exists)
	if err != nil {
		return nil, err
	}
	if exists {
		return nil, ErrAlreadyFriends
	}

	// Check if request already exists (in either direction)
	err = r.pool.QueryRow(ctx, `
		SELECT EXISTS(
			SELECT 1 FROM friend_requests
			WHERE ((from_user_id = $1 AND to_user_id = $2) OR (from_user_id = $2 AND to_user_id = $1))
			AND status = 'pending'
		)
	`, fromUserID, toUserID).Scan(&exists)
	if err != nil {
		return nil, err
	}
	if exists {
		return nil, ErrRequestAlreadyExists
	}

	req := &models.FriendRequest{
		FromUserID: fromUserID,
		ToUserID:   toUserID,
		Status:     models.FriendRequestPending,
	}

	err = r.pool.QueryRow(ctx, `
		INSERT INTO friend_requests (from_user_id, to_user_id, status)
		VALUES ($1, $2, $3)
		RETURNING id, created_at, updated_at
	`, fromUserID, toUserID, models.FriendRequestPending).Scan(&req.ID, &req.CreatedAt, &req.UpdatedAt)

	if err != nil {
		return nil, err
	}

	return req, nil
}

func (r *FriendshipRepository) GetFriendRequestByID(ctx context.Context, id uuid.UUID) (*models.FriendRequest, error) {
	req := &models.FriendRequest{}
	err := r.pool.QueryRow(ctx, `
		SELECT id, from_user_id, to_user_id, status, created_at, updated_at
		FROM friend_requests
		WHERE id = $1
	`, id).Scan(&req.ID, &req.FromUserID, &req.ToUserID, &req.Status, &req.CreatedAt, &req.UpdatedAt)

	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrFriendRequestNotFound
	}
	if err != nil {
		return nil, err
	}

	return req, nil
}

func (r *FriendshipRepository) GetPendingRequestsForUser(ctx context.Context, userID uuid.UUID) ([]*models.FriendRequest, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT
			fr.id, fr.from_user_id, fr.to_user_id, fr.status, fr.created_at, fr.updated_at,
			u.id, u.friend_number, u.google_id, u.email, u.display_name, u.avatar_url, u.created_at, u.updated_at
		FROM friend_requests fr
		JOIN users u ON u.id = fr.from_user_id
		WHERE fr.to_user_id = $1 AND fr.status = 'pending'
		ORDER BY fr.created_at DESC
	`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var requests []*models.FriendRequest
	for rows.Next() {
		req := &models.FriendRequest{
			FromUser: &models.User{},
		}
		err := rows.Scan(
			&req.ID, &req.FromUserID, &req.ToUserID, &req.Status, &req.CreatedAt, &req.UpdatedAt,
			&req.FromUser.ID, &req.FromUser.FriendNumber, &req.FromUser.GoogleID, &req.FromUser.Email,
			&req.FromUser.DisplayName, &req.FromUser.AvatarURL,
			&req.FromUser.CreatedAt, &req.FromUser.UpdatedAt,
		)
		if err != nil {
			return nil, err
		}
		requests = append(requests, req)
	}

	return requests, rows.Err()
}

func (r *FriendshipRepository) GetSentRequestsForUser(ctx context.Context, userID uuid.UUID) ([]*models.FriendRequest, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT
			fr.id, fr.from_user_id, fr.to_user_id, fr.status, fr.created_at, fr.updated_at,
			u.id, u.friend_number, u.google_id, u.email, u.display_name, u.avatar_url, u.created_at, u.updated_at
		FROM friend_requests fr
		JOIN users u ON u.id = fr.to_user_id
		WHERE fr.from_user_id = $1 AND fr.status = 'pending'
		ORDER BY fr.created_at DESC
	`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var requests []*models.FriendRequest
	for rows.Next() {
		req := &models.FriendRequest{
			ToUser: &models.User{},
		}
		err := rows.Scan(
			&req.ID, &req.FromUserID, &req.ToUserID, &req.Status, &req.CreatedAt, &req.UpdatedAt,
			&req.ToUser.ID, &req.ToUser.FriendNumber, &req.ToUser.GoogleID, &req.ToUser.Email,
			&req.ToUser.DisplayName, &req.ToUser.AvatarURL,
			&req.ToUser.CreatedAt, &req.ToUser.UpdatedAt,
		)
		if err != nil {
			return nil, err
		}
		requests = append(requests, req)
	}

	return requests, rows.Err()
}

func (r *FriendshipRepository) AcceptFriendRequest(ctx context.Context, requestID, userID uuid.UUID) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var fromUserID, toUserID uuid.UUID
	var status models.FriendRequestStatus
	err = tx.QueryRow(ctx, `
		SELECT from_user_id, to_user_id, status
		FROM friend_requests
		WHERE id = $1 FOR UPDATE
	`, requestID).Scan(&fromUserID, &toUserID, &status)

	if errors.Is(err, pgx.ErrNoRows) {
		return ErrFriendRequestNotFound
	}
	if err != nil {
		return err
	}

	if toUserID != userID {
		return ErrFriendRequestNotFound
	}

	if status != models.FriendRequestPending {
		return ErrFriendRequestNotFound
	}

	_, err = tx.Exec(ctx, `
		UPDATE friend_requests
		SET status = 'accepted'
		WHERE id = $1
	`, requestID)
	if err != nil {
		return err
	}

	// Create bidirectional friendship
	_, err = tx.Exec(ctx, `
		INSERT INTO friendships (user_id, friend_id)
		VALUES ($1, $2), ($2, $1)
		ON CONFLICT DO NOTHING
	`, fromUserID, toUserID)
	if err != nil {
		return err
	}

	return tx.Commit(ctx)
}

func (r *FriendshipRepository) RejectFriendRequest(ctx context.Context, requestID, userID uuid.UUID) error {
	result, err := r.pool.Exec(ctx, `
		UPDATE friend_requests
		SET status = 'rejected'
		WHERE id = $1 AND to_user_id = $2 AND status = 'pending'
	`, requestID, userID)

	if err != nil {
		return err
	}

	if result.RowsAffected() == 0 {
		return ErrFriendRequestNotFound
	}

	return nil
}

func (r *FriendshipRepository) WithdrawRequest(ctx context.Context, requestID, sender uuid.UUID) error {
	result, err := r.pool.Exec(ctx, `
  DELETE FROM friend_requests WHERE id = $1 AND from_user_id = $2 AND status = 'pending'
 `, requestID, sender)
	if err != nil {
		return err
	}
	if result.RowsAffected() == 0 {
		return ErrFriendRequestNotFound
	}
	return nil
}

func (r *FriendshipRepository) GetFriends(ctx context.Context, userID uuid.UUID) ([]*models.Friendship, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT
			f.id, f.user_id, f.friend_id, f.created_at,
			u.id, u.friend_number, u.google_id, u.email, u.display_name, u.avatar_url, u.created_at, u.updated_at
		FROM friendships f
		JOIN users u ON u.id = f.friend_id
		WHERE f.user_id = $1
		ORDER BY u.display_name
	`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var friendships []*models.Friendship
	for rows.Next() {
		f := &models.Friendship{
			Friend: &models.User{},
		}
		err := rows.Scan(
			&f.ID, &f.UserID, &f.FriendID, &f.CreatedAt,
			&f.Friend.ID, &f.Friend.FriendNumber, &f.Friend.GoogleID, &f.Friend.Email,
			&f.Friend.DisplayName, &f.Friend.AvatarURL,
			&f.Friend.CreatedAt, &f.Friend.UpdatedAt,
		)
		if err != nil {
			return nil, err
		}
		friendships = append(friendships, f)
	}

	return friendships, rows.Err()
}

func (r *FriendshipRepository) AreFriends(ctx context.Context, userID, friendID uuid.UUID) (bool, error) {
	var exists bool
	err := r.pool.QueryRow(ctx, `
		SELECT EXISTS(
			SELECT 1 FROM friendships
			WHERE user_id = $1 AND friend_id = $2
		)
	`, userID, friendID).Scan(&exists)
	return exists, err
}

func (r *FriendshipRepository) RemoveFriend(ctx context.Context, userID, friendID uuid.UUID) error {
	result, err := r.pool.Exec(ctx, `
		DELETE FROM friendships
		WHERE (user_id = $1 AND friend_id = $2) OR (user_id = $2 AND friend_id = $1)
	`, userID, friendID)

	if err != nil {
		return err
	}

	if result.RowsAffected() == 0 {
		return ErrFriendshipNotFound
	}

	return nil
}
