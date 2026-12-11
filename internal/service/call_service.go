package service

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"

	"shiba/internal/livekit"
	"shiba/internal/models"
	"shiba/internal/repository"
)

var (
	ErrCannotStartCall    = errors.New("insufficient permissions to start call")
	ErrCannotEndCall      = errors.New("insufficient permissions to end call")
	ErrCannotMuteInCall   = errors.New("insufficient permissions to mute participant")
	ErrCannotKickFromCall = errors.New("insufficient permissions to kick from call")
	ErrNotChatroomMember  = errors.New("user is not a member of this chatroom")
	ErrCannotMuteSelf     = errors.New("cannot mute yourself via admin action")
)

type CallService struct {
	callRepo     *repository.CallRepository
	chatroomRepo *repository.ChatroomRepository
	userRepo     *repository.UserRepository
	livekit      *livekit.Client
	browsers     *ContainerService
}

func NewCallService(
	callRepo *repository.CallRepository,
	chatroomRepo *repository.ChatroomRepository,
	userRepo *repository.UserRepository,
	livekitClient *livekit.Client,
	browsers *ContainerService,
) *CallService {
	return &CallService{
		callRepo:     callRepo,
		chatroomRepo: chatroomRepo,
		userRepo:     userRepo,
		livekit:      livekitClient,
		browsers:     browsers,
	}
}

func (s *CallService) GetCallWithParticipants(ctx context.Context, callID uuid.UUID) (*models.Call, error) {
	call, err := s.callRepo.GetCallWithParticipants(ctx, callID)
	if err != nil {
		return nil, err
	}
	browser, err := s.browsers.getBrowser(ctx, callID)
	if err != nil {
		return nil, err
	}
	call.BrowserContainer = browser
	return call, nil
}

func (s *CallService) StartCall(ctx context.Context, chatroomID, userID uuid.UUID) (*models.StartCallResponse, error) {
	member, err := s.chatroomRepo.GetMember(ctx, chatroomID, userID)
	if err != nil {
		if errors.Is(err, repository.ErrMemberNotFound) {
			return nil, ErrNotChatroomMember
		}
		return nil, err
	}

	if !member.Role.CanStartCall() {
		return nil, ErrCannotStartCall
	}

	// A closed tab can leave an admission row after LiveKit has emptied the room.
	// An authorized host can resume it; no active viewer means there is nothing to join.
	existing, err := s.callRepo.GetActiveByChatroomID(ctx, chatroomID)
	if err == nil {
		viewers, err := s.livekit.ConnectedViewers(ctx, existing.LiveKitRoom)
		if err != nil {
			return nil, err
		}
		if len(viewers) > 0 {
			return nil, repository.ErrCallAlreadyActive
		}
		if _, err := s.livekit.CreateRoom(ctx, existing.LiveKitRoom); err != nil {
			return nil, fmt.Errorf("failed to create livekit room: %w", err)
		}
		admission, err := s.admit(ctx, existing, userID)
		return (*models.StartCallResponse)(admission), err
	}
	if !errors.Is(err, repository.ErrCallNotFound) {
		return nil, err
	}

	roomName := fmt.Sprintf("chatroom-%s-%s", chatroomID.String(), uuid.New().String()[:8])

	_, err = s.livekit.CreateRoom(ctx, roomName)
	if err != nil {
		return nil, fmt.Errorf("failed to create livekit room: %w", err)
	}

	call := &models.Call{
		ChatroomID:  chatroomID,
		LiveKitRoom: roomName,
		StartedBy:   userID,
	}

	err = s.callRepo.Create(ctx, call)
	if err != nil {
		_ = s.livekit.DeleteRoom(ctx, roomName)
		return nil, err
	}

	admission, err := s.admit(ctx, call, userID)
	if err != nil {
		_ = s.callRepo.EndCall(ctx, call.ID)
		_ = s.livekit.DeleteRoom(ctx, roomName)
		return nil, err
	}
	return (*models.StartCallResponse)(admission), nil
}

func (s *CallService) GetActiveCall(ctx context.Context, chatroomID, userID uuid.UUID) (*models.Call, error) {
	_, err := s.chatroomRepo.GetMember(ctx, chatroomID, userID)
	if err != nil {
		if errors.Is(err, repository.ErrMemberNotFound) {
			return nil, ErrNotChatroomMember
		}
		return nil, err
	}

	call, err := s.callRepo.GetActiveByChatroomID(ctx, chatroomID)
	if err != nil {
		return nil, err
	}

	return s.GetCallWithParticipants(ctx, call.ID)
}

// GetScreening returns only users actually connected to the media server.
// Admission rows may outlive a closed tab, and are created before a connection succeeds.
func (s *CallService) GetScreening(ctx context.Context, chatroomID, userID uuid.UUID) (*models.Call, error) {
	call, err := s.GetActiveCall(ctx, chatroomID, userID)
	if err != nil {
		return nil, err
	}
	viewers, err := s.livekit.ConnectedViewers(ctx, call.LiveKitRoom)
	if err != nil {
		return nil, err
	}
	if len(viewers) == 0 {
		return nil, repository.ErrCallNotFound
	}
	participants := call.Participants[:0]
	for _, participant := range call.Participants {
		if viewers[participant.UserID] {
			participants = append(participants, participant)
		}
	}
	call.Participants = participants
	call.ParticipantCount = len(viewers)
	return call, nil
}

func (s *CallService) JoinCall(ctx context.Context, chatroomID, userID uuid.UUID) (*models.JoinCallResponse, error) {
	member, err := s.chatroomRepo.GetMember(ctx, chatroomID, userID)
	if err != nil {
		if errors.Is(err, repository.ErrMemberNotFound) {
			return nil, ErrNotChatroomMember
		}
		return nil, err
	}

	if member.IsBanned {
		return nil, repository.ErrUserBanned
	}

	call, err := s.callRepo.GetActiveByChatroomID(ctx, chatroomID)
	if err != nil {
		return nil, err
	}

	viewers, err := s.livekit.ConnectedViewers(ctx, call.LiveKitRoom)
	if err != nil {
		return nil, err
	}
	if len(viewers) == 0 && !member.Role.CanStartCall() {
		return nil, repository.ErrCallNotFound
	}
	return s.admit(ctx, call, userID)
}

func (s *CallService) admit(ctx context.Context, call *models.Call, userID uuid.UUID) (*models.JoinCallResponse, error) {
	_, err := s.callRepo.AddParticipant(ctx, call.ID, userID)
	if err != nil && !errors.Is(err, repository.ErrAlreadyInCall) {
		return nil, err
	}

	user, err := s.userRepo.GetByID(ctx, userID)
	if err != nil {
		return nil, err
	}

	chatroom, err := s.chatroomRepo.GetByID(ctx, call.ChatroomID)
	if err != nil {
		return nil, err
	}
	isMaster := chatroom.MasterID == userID

	// Master can publish data (for browser control), others cannot
	token, err := s.livekit.GenerateParticipantToken(call.LiveKitRoom, userID.String(), user.DisplayName, isMaster)
	if err != nil {
		return nil, fmt.Errorf("failed to generate livekit token: %w", err)
	}

	call, err = s.GetCallWithParticipants(ctx, call.ID)
	if err != nil {
		return nil, err
	}

	return &models.JoinCallResponse{
		Call:  call,
		Token: token,
	}, nil
}

// LeaveCall removes a user from a call, auto-ending if last participant
func (s *CallService) LeaveCall(ctx context.Context, chatroomID, userID uuid.UUID) error {
	call, err := s.callRepo.GetActiveByChatroomID(ctx, chatroomID)
	if err != nil {
		return err
	}

	err = s.callRepo.RemoveParticipant(ctx, call.ID, userID)
	if err != nil {
		return err
	}

	count, err := s.callRepo.GetActiveParticipantCount(ctx, call.ID)
	if err != nil {
		return err
	}

	if count == 0 {
		return s.endCallInternal(ctx, call)
	}

	return nil
}

func (s *CallService) EndCall(ctx context.Context, callID, userID uuid.UUID) error {
	call, err := s.callRepo.GetActiveByID(ctx, callID)
	if err != nil {
		return err
	}

	member, err := s.chatroomRepo.GetMember(ctx, call.ChatroomID, userID)
	if err != nil {
		if errors.Is(err, repository.ErrMemberNotFound) {
			return ErrNotChatroomMember
		}
		return err
	}

	canEnd := call.StartedBy == userID || member.Role.CanStartCall()
	if !canEnd {
		return ErrCannotEndCall
	}

	return s.endCallInternal(ctx, call)
}

// endCallInternal ends a call without permission checks
func (s *CallService) endCallInternal(ctx context.Context, call *models.Call) error {
	if err := s.browsers.StopBrowserInternal(ctx, call.ID); err != nil {
		return err
	}

	err := s.callRepo.EndCall(ctx, call.ID)
	if err != nil {
		return err
	}

	// Catch a browser created between the first deletion and the end of the call.
	browserErr := s.browsers.StopBrowserInternal(ctx, call.ID)

	err = s.livekit.DeleteRoom(ctx, call.LiveKitRoom)
	if err != nil {
		// Log but don't fail - room might already be gone
		// TODO: add proper logging
	}

	return browserErr
}

func (s *CallService) MuteParticipant(ctx context.Context, callID, targetUserID, actorID uuid.UUID, muted bool) error {
	call, err := s.callRepo.GetActiveByID(ctx, callID)
	if err != nil {
		return err
	}

	actor, err := s.chatroomRepo.GetMember(ctx, call.ChatroomID, actorID)
	if err != nil {
		if errors.Is(err, repository.ErrMemberNotFound) {
			return ErrNotChatroomMember
		}
		return err
	}

	if !actor.Role.CanManageMembers() {
		return ErrCannotMuteInCall
	}

	if targetUserID == actorID {
		return ErrCannotMuteSelf
	}

	_, err = s.callRepo.GetParticipant(ctx, callID, targetUserID)
	if err != nil {
		return err
	}

	err = s.callRepo.SetParticipantMuted(ctx, callID, targetUserID, muted)
	if err != nil {
		return err
	}

	err = s.livekit.MuteParticipant(ctx, call.LiveKitRoom, targetUserID.String(), muted)
	if err != nil {
		// Log but don't fail - participant might not be connected yet
		// TODO: add proper logging
	}

	return nil
}

func (s *CallService) KickFromCall(ctx context.Context, callID, targetUserID, actorID uuid.UUID) error {
	call, err := s.callRepo.GetActiveByID(ctx, callID)
	if err != nil {
		return err
	}

	actor, err := s.chatroomRepo.GetMember(ctx, call.ChatroomID, actorID)
	if err != nil {
		if errors.Is(err, repository.ErrMemberNotFound) {
			return ErrNotChatroomMember
		}
		return err
	}

	if !actor.Role.CanManageMembers() {
		return ErrCannotKickFromCall
	}

	if targetUserID == actorID {
		return errors.New("cannot kick yourself from call")
	}

	_, err = s.callRepo.GetParticipant(ctx, callID, targetUserID)
	if err != nil {
		return err
	}

	err = s.callRepo.RemoveParticipant(ctx, callID, targetUserID)
	if err != nil {
		return err
	}

	err = s.livekit.RemoveParticipant(ctx, call.LiveKitRoom, targetUserID.String())
	if err != nil {
		// TODO: add proper logging
	}

	count, err := s.callRepo.GetActiveParticipantCount(ctx, callID)
	if err != nil {
		return err
	}

	if count == 0 {
		return s.endCallInternal(ctx, call)
	}

	return nil
}

func (s *CallService) GetCallByID(ctx context.Context, callID, userID uuid.UUID) (*models.Call, error) {
	call, err := s.callRepo.GetByID(ctx, callID)
	if err != nil {
		return nil, err
	}

	_, err = s.chatroomRepo.GetMember(ctx, call.ChatroomID, userID)
	if err != nil {
		if errors.Is(err, repository.ErrMemberNotFound) {
			return nil, ErrNotChatroomMember
		}
		return nil, err
	}

	return s.GetCallWithParticipants(ctx, callID)
}

func (s *CallService) IsUserInCall(ctx context.Context, callID, userID uuid.UUID) (bool, error) {
	return s.callRepo.IsUserInCall(ctx, callID, userID)
}

func (s *CallService) GetLiveKitURL() string {
	return s.livekit.GetURL()
}
