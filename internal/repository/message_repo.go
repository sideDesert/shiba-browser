package repository

import (
	"context"
	"errors"
	"slices"
	"time"
	"unicode/utf16"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"shiba/internal/models"
)

var (
	ErrMessageContext  = errors.New("invalid reply or mention")
	ErrMessageNotFound = errors.New("message not found")
	ErrNotMessageOwner = errors.New("not the message owner")
)

type MessageRepository struct {
	pool *pgxpool.Pool
}

func NewMessageRepository(pool *pgxpool.Pool) *MessageRepository {
	return &MessageRepository{pool: pool}
}

func (r *MessageRepository) Create(ctx context.Context, message *models.Message) error {
	if len(message.Mentions) > 32 {
		return ErrMessageContext
	}
	if len(message.Mentions) > 0 {
		text := utf16.Encode([]rune(message.Content))
		end := 0
		for _, m := range message.Mentions {
			token := utf16.Encode([]rune("@" + m.Name))
			if m.Start < end || m.Start > len(text)-len(token) || !slices.Equal(text[m.Start:m.Start+len(token)], token) {
				return ErrMessageContext
			}
			end = m.Start + len(token)
		}
	}
	err := r.pool.QueryRow(ctx, `
		INSERT INTO chat_messages (chatroom_id, user_id, content, reply_to_id, mentions)
		SELECT $1, $2, $3, $4, $5
		WHERE ($4::uuid IS NULL OR EXISTS (
			SELECT 1 FROM chat_messages WHERE id=$4 AND chatroom_id=$1 AND NOT is_deleted
		)) AND NOT EXISTS (
			SELECT 1 FROM jsonb_array_elements(NULLIF($5::jsonb,'null'::jsonb)) AS mention
			WHERE NOT EXISTS (
				SELECT 1 FROM chatroom_members cm JOIN users u ON u.id=cm.user_id
				WHERE cm.chatroom_id=$1 AND NOT cm.is_banned AND cm.user_id=(mention->>'userId')::uuid
				AND u.display_name=mention->>'name'
			)
		)
		RETURNING id, is_edited, is_deleted, created_at, updated_at
	`, message.ChatroomID, message.UserID, message.Content, message.ReplyToID, message.Mentions).Scan(
		&message.ID, &message.IsEdited, &message.IsDeleted,
		&message.CreatedAt, &message.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrMessageContext
	}
	return err
}

const messageContext = `m.mentions, (
 SELECT json_build_object('id',p.id,'userId',p.user_id,'author',a.display_name,
 'content',CASE WHEN p.is_deleted THEN '' ELSE left(p.content,180) END,'deleted',p.is_deleted)
 FROM chat_messages p JOIN users a ON a.id=p.user_id
 WHERE p.id=m.reply_to_id AND p.chatroom_id=m.chatroom_id
)`

func (r *MessageRepository) GetByID(ctx context.Context, id uuid.UUID) (*models.Message, error) {
	message := &models.Message{}
	err := r.pool.QueryRow(ctx, `
		SELECT id, chatroom_id, user_id, content, is_edited, is_deleted, created_at, updated_at
		FROM chat_messages
		WHERE id = $1
	`, id).Scan(
		&message.ID, &message.ChatroomID, &message.UserID, &message.Content,
		&message.IsEdited, &message.IsDeleted, &message.CreatedAt, &message.UpdatedAt,
	)

	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrMessageNotFound
	}
	if err != nil {
		return nil, err
	}

	return message, nil
}

func (r *MessageRepository) GetByIDWithUser(ctx context.Context, id uuid.UUID) (*models.Message, error) {
	message := &models.Message{User: &models.User{}}
	err := r.pool.QueryRow(ctx, `
		SELECT m.id, m.chatroom_id, m.user_id, m.content, m.is_edited, m.is_deleted, m.created_at, m.updated_at, `+messageContext+`,
		       u.id, u.google_id, u.email, u.display_name, u.avatar_url, u.created_at, u.updated_at
		FROM chat_messages m
		JOIN users u ON u.id = m.user_id
		WHERE m.id = $1
	`, id).Scan(
		&message.ID, &message.ChatroomID, &message.UserID, &message.Content,
		&message.IsEdited, &message.IsDeleted, &message.CreatedAt, &message.UpdatedAt,
		&message.Mentions, &message.Reply, &message.User.ID, &message.User.GoogleID, &message.User.Email,
		&message.User.DisplayName, &message.User.AvatarURL,
		&message.User.CreatedAt, &message.User.UpdatedAt,
	)

	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrMessageNotFound
	}
	if err != nil {
		return nil, err
	}

	return message, nil
}

func (r *MessageRepository) GetMessages(ctx context.Context, chatroomID uuid.UUID, limit int, before *time.Time) ([]*models.Message, error) {
	var rows pgx.Rows
	var err error

	if before != nil {
		rows, err = r.pool.Query(ctx, `
			SELECT m.id, m.chatroom_id, m.user_id, m.content, m.is_edited, m.is_deleted, m.created_at, m.updated_at, `+messageContext+`,
			       u.id, u.google_id, u.email, u.display_name, u.avatar_url, u.created_at, u.updated_at
			FROM chat_messages m
			JOIN users u ON u.id = m.user_id
			WHERE m.chatroom_id = $1 AND m.created_at < $2
			ORDER BY m.created_at DESC
			LIMIT $3
		`, chatroomID, before, limit+1) // +1 to check if there are more
	} else {
		rows, err = r.pool.Query(ctx, `
			SELECT m.id, m.chatroom_id, m.user_id, m.content, m.is_edited, m.is_deleted, m.created_at, m.updated_at, `+messageContext+`,
			       u.id, u.google_id, u.email, u.display_name, u.avatar_url, u.created_at, u.updated_at
			FROM chat_messages m
			JOIN users u ON u.id = m.user_id
			WHERE m.chatroom_id = $1
			ORDER BY m.created_at DESC
			LIMIT $2
		`, chatroomID, limit+1)
	}

	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var messages []*models.Message
	for rows.Next() {
		m := &models.Message{User: &models.User{}}
		err := rows.Scan(
			&m.ID, &m.ChatroomID, &m.UserID, &m.Content,
			&m.IsEdited, &m.IsDeleted, &m.CreatedAt, &m.UpdatedAt,
			&m.Mentions, &m.Reply, &m.User.ID, &m.User.GoogleID, &m.User.Email,
			&m.User.DisplayName, &m.User.AvatarURL,
			&m.User.CreatedAt, &m.User.UpdatedAt,
		)
		if err != nil {
			return nil, err
		}
		messages = append(messages, m)
	}

	return messages, rows.Err()
}

func (r *MessageRepository) Update(ctx context.Context, id uuid.UUID, content string) (*models.Message, error) {
	message := &models.Message{}
	err := r.pool.QueryRow(ctx, `
		UPDATE chat_messages
		SET content = $2, mentions = NULL, is_edited = true
		WHERE id = $1 AND is_deleted = false
		RETURNING id, chatroom_id, user_id, content, is_edited, is_deleted, created_at, updated_at
	`, id, content).Scan(
		&message.ID, &message.ChatroomID, &message.UserID, &message.Content,
		&message.IsEdited, &message.IsDeleted, &message.CreatedAt, &message.UpdatedAt,
	)

	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrMessageNotFound
	}
	if err != nil {
		return nil, err
	}

	return message, nil
}

func (r *MessageRepository) SoftDelete(ctx context.Context, id uuid.UUID) error {
	result, err := r.pool.Exec(ctx, `
		UPDATE chat_messages
		SET is_deleted = true, content = '[deleted]', mentions = NULL
		WHERE id = $1 AND is_deleted = false
	`, id)

	if err != nil {
		return err
	}
	if result.RowsAffected() == 0 {
		return ErrMessageNotFound
	}

	return nil
}

func (r *MessageRepository) MarkAsRead(ctx context.Context, messageID, userID uuid.UUID) error {
	_, err := r.pool.Exec(ctx, `
		INSERT INTO message_read_receipts (message_id, user_id)
		VALUES ($1, $2)
		ON CONFLICT (message_id, user_id) DO NOTHING
	`, messageID, userID)
	return err
}

func (r *MessageRepository) MarkMultipleAsRead(ctx context.Context, messageIDs []uuid.UUID, userID uuid.UUID) error {
	if len(messageIDs) == 0 {
		return nil
	}

	batch := &pgx.Batch{}
	for _, msgID := range messageIDs {
		batch.Queue(`
			INSERT INTO message_read_receipts (message_id, user_id)
			VALUES ($1, $2)
			ON CONFLICT (message_id, user_id) DO NOTHING
		`, msgID, userID)
	}

	results := r.pool.SendBatch(ctx, batch)
	defer results.Close()

	for range messageIDs {
		if _, err := results.Exec(); err != nil {
			return err
		}
	}

	return nil
}

func (r *MessageRepository) GetReadReceipts(ctx context.Context, messageID uuid.UUID) ([]*models.MessageReadReceipt, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT rr.id, rr.message_id, rr.user_id, rr.read_at,
		       u.id, u.google_id, u.email, u.display_name, u.avatar_url, u.created_at, u.updated_at
		FROM message_read_receipts rr
		JOIN users u ON u.id = rr.user_id
		WHERE rr.message_id = $1
		ORDER BY rr.read_at
	`, messageID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var receipts []*models.MessageReadReceipt
	for rows.Next() {
		rr := &models.MessageReadReceipt{User: &models.User{}}
		err := rows.Scan(
			&rr.ID, &rr.MessageID, &rr.UserID, &rr.ReadAt,
			&rr.User.ID, &rr.User.GoogleID, &rr.User.Email,
			&rr.User.DisplayName, &rr.User.AvatarURL,
			&rr.User.CreatedAt, &rr.User.UpdatedAt,
		)
		if err != nil {
			return nil, err
		}
		receipts = append(receipts, rr)
	}

	return receipts, rows.Err()
}

func (r *MessageRepository) GetUnreadCount(ctx context.Context, chatroomID, userID uuid.UUID) (int, error) {
	var count int
	err := r.pool.QueryRow(ctx, `
		SELECT COUNT(*)
		FROM chat_messages m
		WHERE m.chatroom_id = $1
		  AND m.user_id != $2
		  AND m.is_deleted = false
		  AND NOT EXISTS (
			SELECT 1 FROM message_read_receipts rr
			WHERE rr.message_id = m.id AND rr.user_id = $2
		  )
	`, chatroomID, userID).Scan(&count)
	return count, err
}
