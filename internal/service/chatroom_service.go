package service

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"golang.org/x/sync/errgroup"

	"shiba/internal/models"
	"shiba/internal/repository"
)

var (
	ErrNotMaster            = errors.New("only the chatroom master can perform this action")
	ErrCannotTransferToSelf = errors.New("cannot transfer master to yourself")
	ErrTargetNotMember      = errors.New("target user is not a member of this chatroom")
)

type ScreeningPresence interface {
	ConnectedViewers(context.Context, string) (map[uuid.UUID]bool, error)
}

type ChatroomService struct {
	presence     ScreeningPresence
	chatroomRepo *repository.ChatroomRepository
	callRepo     *repository.CallRepository
}

func NewChatroomService(chatroomRepo *repository.ChatroomRepository, callRepo *repository.CallRepository, presence ScreeningPresence) *ChatroomService {
	return &ChatroomService{
		presence:     presence,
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
	rooms, err := s.chatroomRepo.GetUserChatrooms(ctx, userID)
	if err != nil {
		return nil, err
	}
	var group errgroup.Group
	group.SetLimit(4)
	for _, room := range rooms {
		if room.LiveKitRoom == nil {
			continue
		}
		group.Go(func() error {
			viewers, err := s.presence.ConnectedViewers(ctx, *room.LiveKitRoom)
			if err != nil {
				room.PresenceUnavailable = true
				return nil
			}
			if count := len(viewers); count > 0 {
				room.ScreeningViewers = &count
			}
			return nil
		})
	}
	return rooms, group.Wait()
}

func (s *ChatroomService) Update(ctx context.Context, chatroomID, userID uuid.UUID, input *models.UpdateChatroomInput) (*models.Chatroom, error) {
	member, err := s.chatroomRepo.GetMember(ctx, chatroomID, userID)
	if err != nil {
		return nil, err
	}

	if member.IsBanned || !member.Role.CanUpdateChatroom() {
		return nil, repository.ErrInsufficientRole
	}

	return s.chatroomRepo.Update(ctx, chatroomID, input)
}

func (s *ChatroomService) Delete(ctx context.Context, chatroomID, userID uuid.UUID) error {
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
	member, err := s.chatroomRepo.GetMember(ctx, chatroomID, userID)
	if err != nil {
		return "", err
	}

	if member.IsBanned || !member.Role.CanUpdateChatroom() {
		return "", repository.ErrInsufficientRole
	}

	return s.chatroomRepo.RegenerateInviteCode(ctx, chatroomID)
}

func (s *ChatroomService) GetMembers(ctx context.Context, chatroomID, userID uuid.UUID) ([]*models.ChatroomMember, error) {
	_, err := s.chatroomRepo.GetMember(ctx, chatroomID, userID)
	if err != nil {
		return nil, err
	}

	return s.chatroomRepo.GetMembers(ctx, chatroomID)
}

func (s *ChatroomService) UpdateMemberRole(ctx context.Context, chatroomID, targetUserID, actorID uuid.UUID, role models.MemberRole) error {
	actor, err := s.chatroomRepo.GetMember(ctx, chatroomID, actorID)
	if err != nil {
		return err
	}

	if actor.IsBanned || !actor.Role.CanManageMembers() {
		return repository.ErrInsufficientRole
	}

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
	actor, err := s.chatroomRepo.GetMember(ctx, chatroomID, actorID)
	if err != nil {
		return err
	}

	if actor.IsBanned || !actor.Role.CanManageMembers() {
		return repository.ErrInsufficientRole
	}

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
	actor, err := s.chatroomRepo.GetMember(ctx, chatroomID, actorID)
	if err != nil {
		return err
	}

	if actor.IsBanned || !actor.Role.CanManageMembers() {
		return repository.ErrInsufficientRole
	}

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

func (s *ChatroomService) TransferMaster(ctx context.Context, chatroomID, newMasterID, actorID uuid.UUID) error {
	actor, err := s.chatroomRepo.GetMember(ctx, chatroomID, actorID)
	if err != nil {
		return err
	}

	if actor.Role != models.RoleMaster {
		return ErrNotMaster
	}

	if newMasterID == actorID {
		return ErrCannotTransferToSelf
	}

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
func (s *ChatroomService) LeaveWithReconciliation(ctx context.Context, chatroomID, userID uuid.UUID) (*models.ReconciliationResult, error) {
	member, err := s.chatroomRepo.GetMember(ctx, chatroomID, userID)
	if err != nil {
		return nil, err
	}

	if member.IsBanned {
		return nil, repository.ErrUserBanned
	}

	if member.Role != models.RoleMaster {
		err = s.chatroomRepo.RemoveMember(ctx, chatroomID, userID)
		if err != nil {
			return nil, err
		}
		return &models.ReconciliationResult{
			Action: "left",
		}, nil
	}

	result, err := s.chatroomRepo.LeaveWithReconciliation(ctx, chatroomID, userID)
	if err != nil {
		return nil, err
	}

	if result.Action == "deleted" && s.callRepo != nil {
		_ = s.callRepo.EndActiveCallForChatroom(ctx, chatroomID)
	}

	return result, nil
}

func (s *ChatroomService) GetMember(ctx context.Context, chatroomID, userID uuid.UUID) (*models.ChatroomMember, error) {
	return s.chatroomRepo.GetMember(ctx, chatroomID, userID)
}
