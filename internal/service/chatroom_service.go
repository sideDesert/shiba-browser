package service

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
	"golang.org/x/sync/errgroup"

	"shiba/internal/livekit"
	"shiba/internal/models"
	"shiba/internal/repository"
)

type ScreeningPresence interface {
	RemoveParticipant(context.Context, string, string) error
	RoomPresence(context.Context, string) (map[uuid.UUID]bool, *livekit.Screen, error)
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

	chatroom.MyRole = models.RoleAdmin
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
			room.ScreeningState = "idle"
			continue
		}
		group.Go(func() error {
			viewers, streaming, err := s.presence.RoomPresence(ctx, *room.LiveKitRoom)
			setRoomPresence(room, len(viewers), streaming, err)
			return nil
		})
	}
	return rooms, group.Wait()
}

func setRoomPresence(room *models.Chatroom, count int, screen *livekit.Screen, err error) {
	room.PresenceUnavailable = err != nil
	room.ScreeningViewers = nil
	room.ScreeningHostID = nil
	switch {
	case err != nil:
		room.ScreeningState = ""
	case count == 0:
		room.ScreeningState = "idle"
	default:
		room.ScreeningViewers = &count
		room.ScreeningState = "call"
		if screen != nil {
			if screen.HostID != uuid.Nil {
				room.ScreeningHostID = &screen.HostID
			}
			room.ScreeningState = "screening"
		}
	}
}

func (s *ChatroomService) requireRole(ctx context.Context, room, user uuid.UUID, allowed func(models.MemberRole) bool) error {
	member, err := s.chatroomRepo.GetMember(ctx, room, user)
	if err != nil {
		return err
	}
	if member.IsBanned || !allowed(member.Role) {
		return repository.ErrInsufficientRole
	}
	return nil
}

func (s *ChatroomService) Update(ctx context.Context, chatroomID, userID uuid.UUID, input *models.UpdateChatroomInput) (*models.Chatroom, error) {
	if err := s.requireRole(ctx, chatroomID, userID, models.MemberRole.CanUpdateChatroom); err != nil {
		return nil, err
	}

	return s.chatroomRepo.Update(ctx, chatroomID, input)
}

func (s *ChatroomService) Delete(ctx context.Context, chatroomID, userID uuid.UUID) error {
	if err := s.requireRole(ctx, chatroomID, userID, models.MemberRole.CanDeleteChatroom); err != nil {
		return err
	}

	return s.chatroomRepo.Delete(ctx, chatroomID, userID)
}

func (s *ChatroomService) JoinByInviteCode(ctx context.Context, code string, userID uuid.UUID) (*models.Chatroom, error) {
	chatroom, err := s.chatroomRepo.GetByInviteCode(ctx, code)
	if err != nil {
		return nil, err
	}

	err = s.chatroomRepo.AddMember(ctx, chatroom.ID, userID, models.RoleMember)
	if errors.Is(err, repository.ErrAlreadyMember) {
		return s.GetByID(ctx, chatroom.ID, userID)
	}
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
	return s.chatroomRepo.LeaveChatroom(ctx, chatroomID, userID, s.disconnectViewer)
}

func (s *ChatroomService) GetInviteCode(ctx context.Context, roomID, userID uuid.UUID) (string, error) {
	return s.chatroomRepo.GetInviteCode(ctx, roomID, userID)
}

func (s *ChatroomService) RegenerateInviteCode(ctx context.Context, chatroomID, userID uuid.UUID) (string, error) {
	if err := s.requireRole(ctx, chatroomID, userID, models.MemberRole.CanUpdateChatroom); err != nil {
		return "", err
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
	if role != models.RoleAdmin && role != models.RoleMember {
		return repository.ErrInsufficientRole
	}
	return s.chatroomRepo.ChangeRole(ctx, chatroomID, targetUserID, actorID, role)
}

func (s *ChatroomService) disconnectViewer(ctx context.Context, room string, userID uuid.UUID) error {
	if s.presence == nil {
		return errors.New("screening disconnect unavailable")
	}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	return s.presence.RemoveParticipant(ctx, room, userID.String())
}

func (s *ChatroomService) KickMember(ctx context.Context, chatroomID, targetUserID, actorID uuid.UUID) error {
	return s.chatroomRepo.RemoveMember(ctx, chatroomID, targetUserID, s.disconnectViewer, actorID)
}

func (s *ChatroomService) BanMember(ctx context.Context, chatroomID, targetUserID, actorID uuid.UUID) error {
	return s.chatroomRepo.BanMember(ctx, chatroomID, targetUserID, s.disconnectViewer, actorID)
}

func (s *ChatroomService) IsMember(ctx context.Context, chatroomID, userID uuid.UUID) (bool, error) {
	return s.chatroomRepo.IsMember(ctx, chatroomID, userID)
}

func (s *ChatroomService) LeaveWithReconciliation(ctx context.Context, chatroomID, userID uuid.UUID) (*models.ReconciliationResult, error) {
	result, err := s.chatroomRepo.LeaveWithReconciliation(ctx, chatroomID, userID, s.disconnectViewer)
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

func (s *ChatroomService) Invitations(ctx context.Context, user uuid.UUID, origin string) ([]repository.RoomInvitation, error) {
	items, err := s.chatroomRepo.Invitations(ctx, user, origin)
	if err != nil {
		return nil, err
	}
	var group errgroup.Group
	group.SetLimit(4)
	for idx := range items {
		item := &items[idx]
		if item.LiveKitRoom != nil {
			group.Go(func() error {
				viewers, live, err := s.presence.RoomPresence(ctx, *item.LiveKitRoom)
				item.Streaming = err == nil && live != nil && len(viewers) > 0
				return nil
			})
		}
	}
	return items, group.Wait()
}
