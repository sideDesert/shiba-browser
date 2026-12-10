package service

import (
	"context"
	"errors"

	"github.com/google/uuid"

	"shiba/internal/models"
	"shiba/internal/repository"
)

var (
	ErrNotMaster            = errors.New("only the chatroom master can perform this action")
	ErrCannotTransferToSelf = errors.New("cannot transfer master to yourself")
	ErrTargetNotMember      = errors.New("target user is not a member of this chatroom")
)

type ChatroomService struct {
	chatroomRepo *repository.ChatroomRepository
	callRepo     *repository.CallRepository
}

func NewChatroomService(chatroomRepo *repository.ChatroomRepository, callRepo *repository.CallRepository) *ChatroomService {
	return &ChatroomService{
		chatroomRepo: chatroomRepo,
		callRepo:     callRepo,
	}
}

func (s *ChatroomService) Create(ctx context.Context, input *models.CreateChatroomInput, creatorID uuid.UUID) (*models.Chatroom, error) {
	chatroom := &models.Chatroom{
		Name:        input.Name,
		Description: input.Description,
		IconURL:     input.IconURL,
	}

	err := s.chatroomRepo.Create(ctx, chatroom, creatorID)
	if err != nil {
		return nil, err
	}

	return chatroom, nil
}

func (s *ChatroomService) GetByID(ctx context.Context, id uuid.UUID, userID uuid.UUID) (*models.Chatroom, error) {
	chatroom, err := s.chatroomRepo.GetByID(ctx, id)
	if err != nil {
		return nil, err
	}

	// Check if user is member and get their role
	member, err := s.chatroomRepo.GetMember(ctx, id, userID)
	if err != nil {
		if err == repository.ErrMemberNotFound {
			return nil, repository.ErrChatroomNotFound // Hide existence from non-members
		}
		return nil, err
	}

	if member.IsBanned {
		return nil, repository.ErrUserBanned
	}

	chatroom.MyRole = member.Role
	return chatroom, nil
}

func (s *ChatroomService) GetUserChatrooms(ctx context.Context, userID uuid.UUID) ([]*models.Chatroom, error) {
	return s.chatroomRepo.GetUserChatrooms(ctx, userID)
}

func (s *ChatroomService) Update(ctx context.Context, chatroomID, userID uuid.UUID, input *models.UpdateChatroomInput) (*models.Chatroom, error) {
	// Check permissions
	member, err := s.chatroomRepo.GetMember(ctx, chatroomID, userID)
	if err != nil {
		return nil, err
	}

	if !member.Role.CanUpdateChatroom() {
		return nil, repository.ErrInsufficientRole
	}

	return s.chatroomRepo.Update(ctx, chatroomID, input)
}

func (s *ChatroomService) Delete(ctx context.Context, chatroomID, userID uuid.UUID) error {
	// Check permissions - only master can delete
	member, err := s.chatroomRepo.GetMember(ctx, chatroomID, userID)
	if err != nil {
		return err
	}

	if !member.Role.CanDeleteChatroom() {
		return repository.ErrInsufficientRole
	}

	return s.chatroomRepo.Delete(ctx, chatroomID)
}

func (s *ChatroomService) JoinByInviteCode(ctx context.Context, code string, userID uuid.UUID) (*models.Chatroom, error) {
	chatroom, err := s.chatroomRepo.GetByInviteCode(ctx, code)
	if err != nil {
		return nil, err
	}

	err = s.chatroomRepo.AddMember(ctx, chatroom.ID, userID, models.RoleMember)
	if err != nil {
		return nil, err
	}

	chatroom.MyRole = models.RoleMember
	return chatroom, nil
}

func (s *ChatroomService) AddFriends(ctx context.Context, roomID, actorID uuid.UUID, friendIDs []uuid.UUID) (int, error) {
	return s.chatroomRepo.AddFriends(ctx, roomID, actorID, friendIDs)
}

func (s *ChatroomService) Leave(ctx context.Context, chatroomID, userID uuid.UUID) error {
	return s.chatroomRepo.LeaveChatroom(ctx, chatroomID, userID)
}

func (s *ChatroomService) RegenerateInviteCode(ctx context.Context, chatroomID, userID uuid.UUID) (string, error) {
	// Check permissions
	member, err := s.chatroomRepo.GetMember(ctx, chatroomID, userID)
	if err != nil {
		return "", err
	}

	if !member.Role.CanUpdateChatroom() {
		return "", repository.ErrInsufficientRole
	}

	return s.chatroomRepo.RegenerateInviteCode(ctx, chatroomID)
}

// Member Management

func (s *ChatroomService) GetMembers(ctx context.Context, chatroomID, userID uuid.UUID) ([]*models.ChatroomMember, error) {
	// Check if user is member
	_, err := s.chatroomRepo.GetMember(ctx, chatroomID, userID)
	if err != nil {
		return nil, err
	}

	return s.chatroomRepo.GetMembers(ctx, chatroomID)
}

func (s *ChatroomService) UpdateMemberRole(ctx context.Context, chatroomID, targetUserID, actorID uuid.UUID, role models.MemberRole) error {
	// Check actor permissions
	actor, err := s.chatroomRepo.GetMember(ctx, chatroomID, actorID)
	if err != nil {
		return err
	}

	if !actor.Role.CanManageMembers() {
		return repository.ErrInsufficientRole
	}

	// Only master can promote to admin
	if role == models.RoleAdmin && actor.Role != models.RoleMaster {
		return repository.ErrInsufficientRole
	}

	// Cannot set role to master (master transfer would be separate)
	if role == models.RoleMaster {
		return repository.ErrInsufficientRole
	}

	return s.chatroomRepo.UpdateMemberRole(ctx, chatroomID, targetUserID, role)
}

func (s *ChatroomService) KickMember(ctx context.Context, chatroomID, targetUserID, actorID uuid.UUID) error {
	// Check actor permissions
	actor, err := s.chatroomRepo.GetMember(ctx, chatroomID, actorID)
	if err != nil {
		return err
	}

	if !actor.Role.CanManageMembers() {
		return repository.ErrInsufficientRole
	}

	// Check target role - admins can't kick other admins
	target, err := s.chatroomRepo.GetMember(ctx, chatroomID, targetUserID)
	if err != nil {
		return err
	}

	if target.Role == models.RoleAdmin && actor.Role != models.RoleMaster {
		return repository.ErrInsufficientRole
	}

	return s.chatroomRepo.RemoveMember(ctx, chatroomID, targetUserID)
}

func (s *ChatroomService) BanMember(ctx context.Context, chatroomID, targetUserID, actorID uuid.UUID) error {
	// Check actor permissions
	actor, err := s.chatroomRepo.GetMember(ctx, chatroomID, actorID)
	if err != nil {
		return err
	}

	if !actor.Role.CanManageMembers() {
		return repository.ErrInsufficientRole
	}

	// Check target role - admins can't ban other admins
	target, err := s.chatroomRepo.GetMember(ctx, chatroomID, targetUserID)
	if err != nil {
		return err
	}

	if target.Role == models.RoleAdmin && actor.Role != models.RoleMaster {
		return repository.ErrInsufficientRole
	}

	return s.chatroomRepo.BanMember(ctx, chatroomID, targetUserID)
}

func (s *ChatroomService) IsMember(ctx context.Context, chatroomID, userID uuid.UUID) (bool, error) {
	return s.chatroomRepo.IsMember(ctx, chatroomID, userID)
}

func (s *ChatroomService) GetMemberRole(ctx context.Context, chatroomID, userID uuid.UUID) (models.MemberRole, error) {
	member, err := s.chatroomRepo.GetMember(ctx, chatroomID, userID)
	if err != nil {
		return "", err
	}
	return member.Role, nil
}

// TransferMaster transfers chatroom ownership to another member (master only)
func (s *ChatroomService) TransferMaster(ctx context.Context, chatroomID, newMasterID, actorID uuid.UUID) error {
	// Check actor is current master
	actor, err := s.chatroomRepo.GetMember(ctx, chatroomID, actorID)
	if err != nil {
		return err
	}

	if actor.Role != models.RoleMaster {
		return ErrNotMaster
	}

	// Cannot transfer to self
	if newMasterID == actorID {
		return ErrCannotTransferToSelf
	}

	// Check target is a member
	_, err = s.chatroomRepo.GetMember(ctx, chatroomID, newMasterID)
	if err != nil {
		if errors.Is(err, repository.ErrMemberNotFound) {
			return ErrTargetNotMember
		}
		return err
	}

	return s.chatroomRepo.TransferMaster(ctx, chatroomID, newMasterID)
}

// LeaveWithReconciliation handles a member leaving with master succession logic
// Returns the reconciliation result describing what happened
func (s *ChatroomService) LeaveWithReconciliation(ctx context.Context, chatroomID, userID uuid.UUID) (*models.ReconciliationResult, error) {
	// Check user is member
	member, err := s.chatroomRepo.GetMember(ctx, chatroomID, userID)
	if err != nil {
		return nil, err
	}

	if member.IsBanned {
		return nil, repository.ErrUserBanned
	}

	// If not master, simple leave
	if member.Role != models.RoleMaster {
		err = s.chatroomRepo.RemoveMember(ctx, chatroomID, userID)
		if err != nil {
			return nil, err
		}
		return &models.ReconciliationResult{
			Action: "left",
		}, nil
	}

	// Master is leaving - need reconciliation
	result, err := s.chatroomRepo.LeaveWithReconciliation(ctx, chatroomID, userID)
	if err != nil {
		return nil, err
	}

	// If chatroom was deleted, clean up any active calls
	if result.Action == "deleted" && s.callRepo != nil {
		// End any active calls for this chatroom
		_ = s.callRepo.EndActiveCallForChatroom(ctx, chatroomID)
	}

	return result, nil
}

// GetMember returns a specific member of a chatroom
func (s *ChatroomService) GetMember(ctx context.Context, chatroomID, userID uuid.UUID) (*models.ChatroomMember, error) {
	return s.chatroomRepo.GetMember(ctx, chatroomID, userID)
}
