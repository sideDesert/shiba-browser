package service

import (
	"context"
	"time"

	"github.com/google/uuid"

	"shiba/internal/models"
	"shiba/internal/repository"
)

type MessageService struct {
	messageRepo  *repository.MessageRepository
	chatroomRepo *repository.ChatroomRepository
}

func NewMessageService(
	messageRepo *repository.MessageRepository,
	chatroomRepo *repository.ChatroomRepository,
) *MessageService {
	return &MessageService{
		messageRepo:  messageRepo,
		chatroomRepo: chatroomRepo,
	}
}

func (s *MessageService) SendMessage(ctx context.Context, chatroomID, userID uuid.UUID, input models.SendMessageInput) (*models.Message, error) {
	isMember, err := s.chatroomRepo.IsMember(ctx, chatroomID, userID)
	if err != nil {
		return nil, err
	}
	if !isMember {
		return nil, repository.ErrMemberNotFound
	}

	message := &models.Message{
		ChatroomID: chatroomID,
		UserID:     userID,
		Content:    input.Content,
		ReplyToID:  input.ReplyToID,
		Mentions:   input.Mentions,
	}

	if err := s.messageRepo.Create(ctx, message); err != nil {
		return nil, err
	}

	return s.messageRepo.GetByIDWithUser(ctx, message.ID)
}

func (s *MessageService) GetMessages(ctx context.Context, chatroomID, userID uuid.UUID, limit int, cursor string) (*models.MessagePage, error) {
	isMember, err := s.chatroomRepo.IsMember(ctx, chatroomID, userID)
	if err != nil {
		return nil, err
	}
	if !isMember {
		return nil, repository.ErrMemberNotFound
	}

	if limit <= 0 || limit > 100 {
		limit = 50
	}

	var before *time.Time
	if cursor != "" {
		t, err := time.Parse(time.RFC3339Nano, cursor)
		if err == nil {
			before = &t
		}
	}

	messages, err := s.messageRepo.GetMessages(ctx, chatroomID, limit, before)
	if err != nil {
		return nil, err
	}

	hasMore := len(messages) > limit
	if hasMore {
		messages = messages[:limit]
	}

	var nextCursor string
	if hasMore && len(messages) > 0 {
		nextCursor = messages[len(messages)-1].CreatedAt.Format(time.RFC3339Nano)
	}

	return &models.MessagePage{
		Messages:   messages,
		NextCursor: nextCursor,
		HasMore:    hasMore,
	}, nil
}

func (s *MessageService) EditMessage(ctx context.Context, messageID, userID uuid.UUID, content string) (*models.Message, error) {
	message, err := s.messageRepo.GetByID(ctx, messageID)
	if err != nil {
		return nil, err
	}

	if message.UserID != userID {
		return nil, repository.ErrNotMessageOwner
	}

	if message.IsDeleted {
		return nil, repository.ErrMessageNotFound
	}

	return s.messageRepo.Update(ctx, messageID, content)
}

func (s *MessageService) DeleteMessage(ctx context.Context, messageID, userID uuid.UUID) error {
	message, err := s.messageRepo.GetByID(ctx, messageID)
	if err != nil {
		return err
	}

	if message.UserID != userID {
		return repository.ErrNotMessageOwner
	}

	return s.messageRepo.SoftDelete(ctx, messageID)
}

func (s *MessageService) MarkAsRead(ctx context.Context, messageID, userID uuid.UUID) error {
	message, err := s.messageRepo.GetByID(ctx, messageID)
	if err != nil {
		return err
	}

	isMember, err := s.chatroomRepo.IsMember(ctx, message.ChatroomID, userID)
	if err != nil {
		return err
	}
	if !isMember {
		return repository.ErrMemberNotFound
	}

	return s.messageRepo.MarkAsRead(ctx, messageID, userID)
}

func (s *MessageService) GetReadReceipts(ctx context.Context, messageID, userID uuid.UUID) ([]*models.MessageReadReceipt, error) {
	message, err := s.messageRepo.GetByID(ctx, messageID)
	if err != nil {
		return nil, err
	}

	isMember, err := s.chatroomRepo.IsMember(ctx, message.ChatroomID, userID)
	if err != nil {
		return nil, err
	}
	if !isMember {
		return nil, repository.ErrMemberNotFound
	}

	return s.messageRepo.GetReadReceipts(ctx, messageID)
}
