package repository

import (
	"context"
	"errors"
	"strconv"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"shiba/internal/models"
)

var ErrUserNotFound = errors.New("user not found")

type UserRepository struct {
	pool *pgxpool.Pool
}

func NewUserRepository(pool *pgxpool.Pool) *UserRepository {
	return &UserRepository{pool: pool}
}

func (r *UserRepository) Create(ctx context.Context, user *models.User) error {
	query := `
		INSERT INTO users (google_id, email, display_name, avatar_url)
		VALUES ($1, $2, $3, $4)
		RETURNING id, friend_number, created_at, updated_at
	`
	return r.pool.QueryRow(ctx, query,
		user.GoogleID,
		user.Email,
		user.DisplayName,
		user.AvatarURL,
	).Scan(&user.ID, &user.FriendNumber, &user.CreatedAt, &user.UpdatedAt)
}

func (r *UserRepository) GetByID(ctx context.Context, id uuid.UUID) (*models.User, error) {
	query := `
		SELECT id, friend_number, google_id, email, display_name, avatar_url, created_at, updated_at
		FROM users
		WHERE id = $1
	`
	user := &models.User{}
	err := r.pool.QueryRow(ctx, query, id).Scan(
		&user.ID,
		&user.FriendNumber, &user.GoogleID,
		&user.Email,
		&user.DisplayName,
		&user.AvatarURL,
		&user.CreatedAt,
		&user.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrUserNotFound
	}
	if err != nil {
		return nil, err
	}
	return user, nil
}

func (r *UserRepository) GetByGoogleID(ctx context.Context, googleID string) (*models.User, error) {
	query := `
		SELECT id, friend_number, google_id, email, display_name, avatar_url, created_at, updated_at
		FROM users
		WHERE google_id = $1
	`
	user := &models.User{}
	err := r.pool.QueryRow(ctx, query, googleID).Scan(
		&user.ID,
		&user.FriendNumber, &user.GoogleID,
		&user.Email,
		&user.DisplayName,
		&user.AvatarURL,
		&user.CreatedAt,
		&user.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrUserNotFound
	}
	if err != nil {
		return nil, err
	}
	return user, nil
}

func (r *UserRepository) GetByEmail(ctx context.Context, email string) (*models.User, error) {
	query := `
		SELECT id, friend_number, google_id, email, display_name, avatar_url, created_at, updated_at
		FROM users
		WHERE email = $1
	`
	user := &models.User{}
	err := r.pool.QueryRow(ctx, query, email).Scan(
		&user.ID,
		&user.FriendNumber, &user.GoogleID,
		&user.Email,
		&user.DisplayName,
		&user.AvatarURL,
		&user.CreatedAt,
		&user.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrUserNotFound
	}
	if err != nil {
		return nil, err
	}
	return user, nil
}

func (r *UserRepository) Update(ctx context.Context, id uuid.UUID, update *models.UserUpdate) (*models.User, error) {
	query := `
		UPDATE users
		SET
			display_name = COALESCE($2, display_name),
			avatar_url = COALESCE($3, avatar_url)
		WHERE id = $1
		RETURNING id, friend_number, google_id, email, display_name, avatar_url, created_at, updated_at
	`
	user := &models.User{}
	err := r.pool.QueryRow(ctx, query, id, update.DisplayName, update.AvatarURL).Scan(
		&user.ID,
		&user.FriendNumber, &user.GoogleID,
		&user.Email,
		&user.DisplayName,
		&user.AvatarURL,
		&user.CreatedAt,
		&user.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrUserNotFound
	}
	if err != nil {
		return nil, err
	}
	return user, nil
}

func (r *UserRepository) Search(ctx context.Context, query string, limit int) ([]*models.User, error) {
	predicate := "display_name ILIKE $1 OR email ILIKE $1"
	var value any = "%" + query + "%"
	if digits, hasPrefix := strings.CutPrefix(query, "#"); hasPrefix {
		number, err := strconv.ParseUint(digits, 10, 31)
		if err != nil || number == 0 {
			return []*models.User{}, nil
		}
		predicate = "friend_number = $1"
		value = int32(number)
	}
	sqlQuery := `
		SELECT id, friend_number, google_id, email, display_name, avatar_url, created_at, updated_at
		FROM users
		WHERE ` + predicate + `
		ORDER BY display_name, friend_number
		LIMIT $2
	`
	rows, err := r.pool.Query(ctx, sqlQuery, value, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	users := make([]*models.User, 0)
	for rows.Next() {
		user := &models.User{}
		if err := rows.Scan(
			&user.ID,
			&user.FriendNumber, &user.GoogleID,
			&user.Email,
			&user.DisplayName,
			&user.AvatarURL,
			&user.CreatedAt,
			&user.UpdatedAt,
		); err != nil {
			return nil, err
		}
		users = append(users, user)
	}
	return users, rows.Err()
}
