package repository

import (
	"context"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"shiba/internal/models"
)

const directReply = `(
 SELECT json_build_object('id',p.id,'userId',p.sender_id,'author',a.display_name,'content',left(p.content,180))
 FROM direct_messages p JOIN users a ON a.id=p.sender_id WHERE p.id=m.reply_to_id
 AND (p.sender_id,p.recipient_id) IN (($1,$2),($2,$1))
)`

type DirectMessage struct {
	Reply     *models.Reply `json:"reply,omitempty"`
	ID        uuid.UUID     `json:"id"`
	UserID    uuid.UUID     `json:"userId"`
	Author    string        `json:"author"`
	Content   string        `json:"content"`
	CreatedAt time.Time     `json:"createdAt"`
}

type DirectMessageRepository struct {
	pool *pgxpool.Pool
}

func NewDirectMessageRepository(pool *pgxpool.Pool) *DirectMessageRepository {
	return &DirectMessageRepository{pool: pool}
}

func (r *DirectMessageRepository) History(ctx context.Context, user, peer uuid.UUID) ([]DirectMessage, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT `+directReply+`, m.id, m.sender_id, u.display_name, m.content, m.created_at
		FROM (
			(SELECT * FROM direct_messages WHERE sender_id = $1 AND recipient_id = $2
			 ORDER BY created_at DESC, id DESC LIMIT 100)
			UNION ALL
			(SELECT * FROM direct_messages WHERE sender_id = $2 AND recipient_id = $1
			 ORDER BY created_at DESC, id DESC LIMIT 100)
			ORDER BY created_at DESC, id DESC
			LIMIT 100
		) AS m JOIN users u ON u.id = m.sender_id
		ORDER BY m.created_at, m.id
	`, user, peer)
	if err != nil {
		return nil, err
	}
	var m DirectMessage
	messages := []DirectMessage{}
	_, err = pgx.ForEachRow(rows, m.fields(), func() error {
		messages = append(messages, m)
		m.Reply = nil
		return nil
	})
	if err != nil {
		return nil, err
	}
	return messages, nil
}

func (m *DirectMessage) fields() []any {
	return []any{&m.Reply, uuidColumn(&m.ID), uuidColumn(&m.UserID), &m.Author, &m.Content, &m.CreatedAt}
}

func (r *DirectMessageRepository) Send(ctx context.Context, user, peer uuid.UUID, content string) (DirectMessage, error) {
	return r.SendReply(ctx, user, peer, content, nil)
}

func (r *DirectMessageRepository) SendReply(ctx context.Context, user, peer uuid.UUID, content string, reply *uuid.UUID) (DirectMessage, error) {
	var m DirectMessage
	err := r.pool.QueryRow(ctx, `
		WITH message AS (
			INSERT INTO direct_messages (sender_id, recipient_id, content, reply_to_id)
			SELECT $1, $2, $3, $4
			FROM friendships
			WHERE user_id = $1 AND friend_id = $2 AND ($4::uuid IS NULL OR EXISTS (
				SELECT 1 FROM direct_messages WHERE id = $4 AND (sender_id,recipient_id) IN (($1,$2),($2,$1))
			))
			RETURNING id, sender_id, content, created_at, reply_to_id
		)
		SELECT `+directReply+`, m.id, m.sender_id, u.display_name, m.content, m.created_at
		FROM message m JOIN users u ON u.id = m.sender_id
	`, user, peer, content, reply).Scan(m.fields()...)
	return m, err
}
