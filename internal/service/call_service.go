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

// StartCall starts a new video call in a chatroom
func (s *CallService) StartCall(ctx context.Context, chatroomID, userID uuid.UUID) (*models.StartCallResponse, error) {
	// Check user is member and has permission to start call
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

	// Generate unique room name for LiveKit
	roomName := fmt.Sprintf("chatroom-%s-%s", chatroomID.String(), uuid.New().String()[:8])

	// Create LiveKit room
	_, err = s.livekit.CreateRoom(ctx, roomName)
	if err != nil {
		return nil, fmt.Errorf("failed to create livekit room: %w", err)
	}

	// Create call record
	call := &models.Call{
		ChatroomID:  chatroomID,
		LiveKitRoom: roomName,
		StartedBy:   userID,
	}

	err = s.callRepo.Create(ctx, call)
	if err != nil {
		// Clean up LiveKit room on failure
		_ = s.livekit.DeleteRoom(ctx, roomName)
		return nil, err
	}

	// Add user as first participant
	_, err = s.callRepo.AddParticipant(ctx, call.ID, userID)
	if err != nil {
		// Clean up on failure
		_ = s.callRepo.EndCall(ctx, call.ID)
		_ = s.livekit.DeleteRoom(ctx, roomName)
		return nil, err
	}

	// Get user for display name
	user, err := s.userRepo.GetByID(ctx, userID)
	if err != nil {
		return nil, err
	}

	// Get chatroom to check if user is master (for browser control permissions)
	chatroom, err := s.chatroomRepo.GetByID(ctx, chatroomID)
	if err != nil {
		return nil, err
	}
	isMaster := chatroom.MasterID == userID

	// Generate LiveKit token for the user
	// Master can publish data (for browser control), others cannot
	token, err := s.livekit.GenerateParticipantToken(roomName, userID.String(), user.DisplayName, isMaster)
	if err != nil {
		return nil, fmt.Errorf("failed to generate livekit token: %w", err)
	}

	// Fetch full call with participants
	call, err = s.GetCallWithParticipants(ctx, call.ID)
	if err != nil {
		return nil, err
	}

	return &models.StartCallResponse{
		Call:  call,
		Token: token,
	}, nil
}

// GetActiveCall returns the active call for a chatroom, if any
func (s *CallService) GetActiveCall(ctx context.Context, chatroomID, userID uuid.UUID) (*models.Call, error) {
	// Check user is member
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

// JoinCall joins an existing call in a chatroom
func (s *CallService) JoinCall(ctx context.Context, chatroomID, userID uuid.UUID) (*models.JoinCallResponse, error) {
	// Check user is member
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

	// Get active call
	call, err := s.callRepo.GetActiveByChatroomID(ctx, chatroomID)
	if err != nil {
		return nil, err
	}

	// Add user as participant (will error if already in call)
	_, err = s.callRepo.AddParticipant(ctx, call.ID, userID)
	if err != nil && !errors.Is(err, repository.ErrAlreadyInCall) {
		return nil, err
	}

	// Get user for display name
	user, err := s.userRepo.GetByID(ctx, userID)
	if err != nil {
		return nil, err
	}

	// Get chatroom to check if user is master (for browser control permissions)
	chatroom, err := s.chatroomRepo.GetByID(ctx, chatroomID)
	if err != nil {
		return nil, err
	}
	isMaster := chatroom.MasterID == userID

	// Generate LiveKit token
	// Master can publish data (for browser control), others cannot
	token, err := s.livekit.GenerateParticipantToken(call.LiveKitRoom, userID.String(), user.DisplayName, isMaster)
	if err != nil {
		return nil, fmt.Errorf("failed to generate livekit token: %w", err)
	}

	// Fetch full call with participants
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
	// Get active call
	call, err := s.callRepo.GetActiveByChatroomID(ctx, chatroomID)
	if err != nil {
		return err
	}

	// Remove participant
	err = s.callRepo.RemoveParticipant(ctx, call.ID, userID)
	if err != nil {
		return err
	}

	// Check if call is now empty
	count, err := s.callRepo.GetActiveParticipantCount(ctx, call.ID)
	if err != nil {
		return err
	}

	// Auto-end call if no participants left
	if count == 0 {
		return s.endCallInternal(ctx, call)
	}

	return nil
}

// EndCall ends a call (requires permission)
func (s *CallService) EndCall(ctx context.Context, callID, userID uuid.UUID) error {
	call, err := s.callRepo.GetActiveByID(ctx, callID)
	if err != nil {
		return err
	}

	// Check permissions: must be call starter, chatroom admin, or chatroom master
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

	// End call in database
	err := s.callRepo.EndCall(ctx, call.ID)
	if err != nil {
		return err
	}

	// Catch a browser created between the first deletion and the end of the call.
	browserErr := s.browsers.StopBrowserInternal(ctx, call.ID)

	// Delete LiveKit room
	err = s.livekit.DeleteRoom(ctx, call.LiveKitRoom)
	if err != nil {
		// Log but don't fail - room might already be gone
		// TODO: add proper logging
	}

	return browserErr
}

// MuteParticipant mutes/unmutes a participant in a call
func (s *CallService) MuteParticipant(ctx context.Context, callID, targetUserID, actorID uuid.UUID, muted bool) error {
	call, err := s.callRepo.GetActiveByID(ctx, callID)
	if err != nil {
		return err
	}

	// Check actor permissions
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

	// Cannot admin-mute yourself
	if targetUserID == actorID {
		return ErrCannotMuteSelf
	}

	// Check target is in call
	_, err = s.callRepo.GetParticipant(ctx, callID, targetUserID)
	if err != nil {
		return err
	}

	// Update muted state in database
	err = s.callRepo.SetParticipantMuted(ctx, callID, targetUserID, muted)
	if err != nil {
		return err
	}

	// Mute in LiveKit
	err = s.livekit.MuteParticipant(ctx, call.LiveKitRoom, targetUserID.String(), muted)
	if err != nil {
		// Log but don't fail - participant might not be connected yet
		// TODO: add proper logging
	}

	return nil
}

// KickFromCall removes a participant from a call
func (s *CallService) KickFromCall(ctx context.Context, callID, targetUserID, actorID uuid.UUID) error {
	call, err := s.callRepo.GetActiveByID(ctx, callID)
	if err != nil {
		return err
	}

	// Check actor permissions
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

	// Cannot kick yourself
	if targetUserID == actorID {
		return errors.New("cannot kick yourself from call")
	}

	// Check target is in call
	_, err = s.callRepo.GetParticipant(ctx, callID, targetUserID)
	if err != nil {
		return err
	}

	// Remove from database
	err = s.callRepo.RemoveParticipant(ctx, callID, targetUserID)
	if err != nil {
		return err
	}

	// Remove from LiveKit room
	err = s.livekit.RemoveParticipant(ctx, call.LiveKitRoom, targetUserID.String())
	if err != nil {
		// Log but don't fail
		// TODO: add proper logging
	}

	// Check if call is now empty
	count, err := s.callRepo.GetActiveParticipantCount(ctx, callID)
	if err != nil {
		return err
	}

	if count == 0 {
		return s.endCallInternal(ctx, call)
	}

	return nil
}

// GetCallByID returns a call by ID with permission check
func (s *CallService) GetCallByID(ctx context.Context, callID, userID uuid.UUID) (*models.Call, error) {
	call, err := s.callRepo.GetByID(ctx, callID)
	if err != nil {
		return nil, err
	}

	// Check user is member of the chatroom
	_, err = s.chatroomRepo.GetMember(ctx, call.ChatroomID, userID)
	if err != nil {
		if errors.Is(err, repository.ErrMemberNotFound) {
			return nil, ErrNotChatroomMember
		}
		return nil, err
	}

	return s.GetCallWithParticipants(ctx, callID)
}

// IsUserInCall checks if a user is currently in a call
func (s *CallService) IsUserInCall(ctx context.Context, callID, userID uuid.UUID) (bool, error) {
	return s.callRepo.IsUserInCall(ctx, callID, userID)
}

// GetLiveKitURL returns the LiveKit server URL for client connection
func (s *CallService) GetLiveKitURL() string {
	return s.livekit.GetURL()
}
