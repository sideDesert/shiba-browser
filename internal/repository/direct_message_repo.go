package repository

import (
	"context"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

type DirectMessage struct {
	ID        uuid.UUID `json:"id"`
	UserID    uuid.UUID `json:"userId"`
	Author    string    `json:"author"`
	Content   string    `json:"content"`
	CreatedAt time.Time `json:"createdAt"`
}

type DirectMessageRepository struct {
	pool *pgxpool.Pool
}

func NewDirectMessageRepository(pool *pgxpool.Pool) *DirectMessageRepository {
	return &DirectMessageRepository{pool: pool}
}

func (r *DirectMessageRepository) History(ctx context.Context, user, peer uuid.UUID) ([]DirectMessage, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT m.id, m.sender_id, u.display_name, m.content, m.created_at
		FROM (
			SELECT id, sender_id, content, created_at
			FROM direct_messages
			WHERE (sender_id = $1 AND recipient_id = $2) OR (sender_id = $2 AND recipient_id = $1)
			ORDER BY created_at DESC, id DESC
			LIMIT 100
		) AS m JOIN users u ON u.id = m.sender_id
		ORDER BY m.created_at, m.id
	`, user, peer)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	messages := []DirectMessage{}
	for rows.Next() {
		var message DirectMessage
		if err := rows.Scan(&message.ID, &message.UserID, &message.Author, &message.Content, &message.CreatedAt); err != nil {
			return nil, err
		}
		messages = append(messages, message)
	}
	return messages, rows.Err()
}

func (r *DirectMessageRepository) Send(ctx context.Context, user, peer uuid.UUID, content string) (DirectMessage, error) {
	var message DirectMessage
	err := r.pool.QueryRow(ctx, `
		WITH message AS (
			INSERT INTO direct_messages (sender_id, recipient_id, content)
			SELECT $1, $2, $3
			FROM friendships
			WHERE user_id = $1 AND friend_id = $2
			RETURNING id, sender_id, content, created_at
		)
		SELECT m.id, m.sender_id, u.display_name, m.content, m.created_at
		FROM message m JOIN users u ON u.id = m.sender_id
	`, user, peer, content).Scan(&message.ID, &message.UserID, &message.Author, &message.Content, &message.CreatedAt)
	return message, err
}
