package service

import (
	"context"

	"github.com/google/uuid"

	"shiba/internal/models"
	"shiba/internal/repository"
)

type FriendshipService struct {
	friendshipRepo *repository.FriendshipRepository
	userRepo       *repository.UserRepository
}

func NewFriendshipService(
	friendshipRepo *repository.FriendshipRepository,
	userRepo *repository.UserRepository,
) *FriendshipService {
	return &FriendshipService{
		friendshipRepo: friendshipRepo,
		userRepo:       userRepo,
	}
}

func (s *FriendshipService) SendFriendRequest(ctx context.Context, fromUserID, toUserID uuid.UUID) (*models.FriendRequest, error) {
	_, err := s.userRepo.GetByID(ctx, toUserID)
	if err != nil {
		return nil, err
	}

	return s.friendshipRepo.CreateFriendRequest(ctx, fromUserID, toUserID)
}

func (s *FriendshipService) GetPendingRequests(ctx context.Context, userID uuid.UUID) ([]*models.FriendRequest, error) {
	return s.friendshipRepo.GetPendingRequestsForUser(ctx, userID)
}

func (s *FriendshipService) GetSentRequests(ctx context.Context, userID uuid.UUID) ([]*models.FriendRequest, error) {
	return s.friendshipRepo.GetSentRequestsForUser(ctx, userID)
}

func (s *FriendshipService) AcceptRequest(ctx context.Context, requestID, userID uuid.UUID) error {
	return s.friendshipRepo.AcceptFriendRequest(ctx, requestID, userID)
}

func (s *FriendshipService) RejectRequest(ctx context.Context, requestID, userID uuid.UUID) error {
	return s.friendshipRepo.RejectFriendRequest(ctx, requestID, userID)
}

func (s *FriendshipService) WithdrawRequest(ctx context.Context, requestID, userID uuid.UUID) error {
	return s.friendshipRepo.WithdrawRequest(ctx, requestID, userID)
}

func (s *FriendshipService) GetFriends(ctx context.Context, userID uuid.UUID) ([]*models.Friendship, error) {
	return s.friendshipRepo.GetFriends(ctx, userID)
}

func (s *FriendshipService) RemoveFriend(ctx context.Context, userID, friendID uuid.UUID) error {
	return s.friendshipRepo.RemoveFriend(ctx, userID, friendID)
}

func (s *FriendshipService) AreFriends(ctx context.Context, userID, friendID uuid.UUID) (bool, error) {
	return s.friendshipRepo.AreFriends(ctx, userID, friendID)
}
