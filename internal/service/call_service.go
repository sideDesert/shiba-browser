package service

import (
	"context"
	"errors"
	"fmt"
	"time"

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

type screeningPhase uint8

const (
	screeningAbsent screeningPhase = iota
	screeningDormant
	screeningLive
)

// A closed tab can leave an active admission row after LiveKit has emptied the room.
func screeningState(call *models.Call, viewers map[uuid.UUID]bool) screeningPhase {
	if call == nil {
		return screeningAbsent
	}
	if len(viewers) == 0 {
		return screeningDormant
	}
	return screeningLive
}

func (s *CallService) screening(ctx context.Context, chatroomID, userID uuid.UUID, next *repository.Admission) (*models.Call, screeningPhase, error) {
	call, err := s.callRepo.PrepareAdmission(ctx, chatroomID, userID, next)
	if errors.Is(err, repository.ErrCallNotFound) {
		return nil, screeningAbsent, nil
	}
	if err != nil {
		return nil, screeningAbsent, err
	}
	viewers, err := s.livekit.ConnectedViewers(ctx, call.LiveKitRoom)
	if err != nil {
		return nil, screeningAbsent, err
	}
	return call, screeningState(call, viewers), nil
}

func (s *CallService) StartCall(ctx context.Context, chatroomID, userID uuid.UUID, admissionID *uuid.UUID) (*models.StartCallResponse, bool, error) {
	member, err := s.chatroomRepo.GetMember(ctx, chatroomID, userID)
	if err != nil {
		if errors.Is(err, repository.ErrMemberNotFound) {
			return nil, false, ErrNotChatroomMember
		}
		return nil, false, err
	}

	if member.IsBanned || !member.Role.CanStartCall() {
		return nil, false, ErrCannotStartCall
	}

	next := repository.Admission{ID: admissionID}
	existing, phase, err := s.screening(ctx, chatroomID, userID, &next)
	if err != nil {
		return nil, false, err
	}
	join := func(active *models.Call) (*models.StartCallResponse, bool, error) {
		resp, err := s.admit(ctx, active, member, next)
		return (*models.StartCallResponse)(resp), true, err
	}
	switch phase {
	case screeningLive:
		if admissionID != nil {
			return join(existing)
		}
		return nil, false, repository.ErrCallAlreadyActive
	case screeningDormant:
		if _, err := s.livekit.CreateRoom(ctx, existing.LiveKitRoom); err != nil {
			return nil, false, fmt.Errorf("failed to create livekit room: %w", err)
		}
		admission, err := s.admit(ctx, existing, member, next)
		return (*models.StartCallResponse)(admission), false, err
	}

	roomName := fmt.Sprintf("chatroom-%s-%s", chatroomID.String(), uuid.New().String()[:8])

	_, err = s.livekit.CreateRoom(ctx, roomName)
	if err != nil {
		return nil, false, fmt.Errorf("failed to create livekit room: %w", err)
	}

	call := &models.Call{
		ChatroomID:  chatroomID,
		LiveKitRoom: roomName,
		StartedBy:   userID,
	}

	err = s.callRepo.Create(ctx, call)
	if err != nil {
		_ = s.livekit.DeleteRoom(ctx, roomName)
		if admissionID != nil && errors.Is(err, repository.ErrCallAlreadyActive) {
			active, err := s.callRepo.GetActiveByChatroomID(ctx, chatroomID)
			if err != nil {
				return nil, false, err
			}
			return join(active)
		}
		return nil, false, err
	}

	admission, err := s.admit(ctx, call, member, next)
	if err != nil {
		cleanup, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
		defer cancel()
		_ = s.leaveParticipant(cleanup, call.ID, nil)
		return nil, false, err
	}
	return (*models.StartCallResponse)(admission), false, nil
}

func (s *CallService) GetActiveCall(ctx context.Context, chatroomID, userID uuid.UUID) (*models.Call, error) {
	member, err := s.chatroomRepo.IsMember(ctx, chatroomID, userID)
	if err != nil {
		return nil, err
	}
	if !member {
		return nil, ErrNotChatroomMember
	}

	// Leaving and ending only need the active ID. A slow worker list should
	// not prevent a participant from leaving.
	return s.callRepo.GetActiveByChatroomID(ctx, chatroomID)
}

// GetScreening returns only users actually connected to the media server.
// Admission rows may outlive a closed tab, and are created before a connection succeeds.
func (s *CallService) GetScreening(ctx context.Context, chatroomID, userID uuid.UUID) (*models.Call, error) {
	call, err := s.GetActiveCall(ctx, chatroomID, userID)
	if err != nil {
		return nil, err
	}
	call, err = s.GetCallWithParticipants(ctx, call.ID)
	if err != nil {
		return nil, err
	}
	viewers, err := s.livekit.ConnectedViewers(ctx, call.LiveKitRoom)
	if err != nil {
		return nil, err
	}
	if screeningState(call, viewers) != screeningLive {
		return nil, repository.ErrCallNotFound
	}
	participants := call.Participants[:0]
	for _, participant := range call.Participants {
		if participant.UserID == userID {
			call.BrowserRevision = participant.BrowserRevision
		}
		if viewers[participant.UserID] {
			participants = append(participants, participant)
		}
	}
	call.Participants = participants
	call.ParticipantCount = len(viewers)
	return call, nil
}

func (s *CallService) JoinCall(ctx context.Context, chatroomID, userID uuid.UUID, admissionID *uuid.UUID) (*models.JoinCallResponse, error) {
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

	next := repository.Admission{ID: admissionID}
	call, phase, err := s.screening(ctx, chatroomID, userID, &next)
	if err != nil {
		return nil, err
	}
	if phase != screeningLive {
		return nil, repository.ErrCallNotFound
	}
	return s.admit(ctx, call, member, next)
}

func (s *CallService) admit(ctx context.Context, call *models.Call, member *models.ChatroomMember, next repository.Admission) (*models.JoinCallResponse, error) {
	user, err := s.userRepo.GetByID(ctx, member.UserID)
	if err != nil {
		return nil, err
	}
	browser, err := s.browsers.getBrowser(ctx, call.ID)
	if err != nil {
		return nil, err
	}
	rejoining := browser != nil && browser.PodName == browserPodName(member.UserID) && browser.Phase == "Running"
	token, err := s.livekit.GenerateParticipantToken(call.LiveKitRoom, member.UserID.String(), user.DisplayName, member.Role.CanControlBrowser(), rejoining)
	if err != nil {
		return nil, fmt.Errorf("failed to generate livekit token: %w", err)
	}
	participants, err := s.callRepo.AdmitParticipant(ctx, call.ID, member, next)
	if err != nil {
		return nil, err
	}
	call.Participants = participants
	call.ParticipantCount = len(participants)
	call.BrowserContainer = browser
	return &models.JoinCallResponse{Call: call, Token: token}, nil
}

func (s *CallService) LeaveCall(ctx context.Context, callID, userID uuid.UUID, admissionID *uuid.UUID) error {
	return s.leaveParticipant(ctx, callID, &repository.Departure{UserID: userID, AdmissionID: admissionID})
}

func (s *CallService) leaveParticipant(ctx context.Context, callID uuid.UUID, departing *repository.Departure) error {
	room, err := s.callRepo.CloseIfEmpty(ctx, callID, departing)
	if err != nil || room == "" {
		return err
	}
	return s.cleanupRetired(ctx, callID, room)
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

	canEnd := !member.IsBanned && member.Role.CanEndCall()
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
	if err := s.callRepo.EndCall(ctx, call.ID); err != nil {
		return err
	}
	return s.cleanupRoom(ctx, call.ID, call.LiveKitRoom)
}

func (s *CallService) cleanupRetired(ctx context.Context, id uuid.UUID, room string) error {
	// Sweep again in cleanupRoom for a launch that finishes during the first deletion.
	_ = s.stopRetiredBrowser(ctx, id)
	return s.cleanupRoom(ctx, id, room)
}

func (s *CallService) stopRetiredBrowser(ctx context.Context, id uuid.UUID) error {
	cleanup, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
	defer cancel()
	return s.browsers.StopBrowserInternal(cleanup, id)
}

func (s *CallService) cleanupRoom(ctx context.Context, id uuid.UUID, room string) error {
	browserErr := s.stopRetiredBrowser(ctx, id)
	cleanup, cancel := context.WithTimeout(context.WithoutCancel(ctx), 3*time.Second)
	defer cancel()
	_ = s.livekit.DeleteRoom(cleanup, room)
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

	if actor.IsBanned || !actor.Role.CanManageMembers() {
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

	if actor.IsBanned || !actor.Role.CanManageMembers() {
		return ErrCannotKickFromCall
	}

	if targetUserID == actorID {
		return errors.New("cannot kick yourself from call")
	}

	room, err := s.callRepo.CloseIfEmpty(ctx, callID, &repository.Departure{UserID: targetUserID, Moderated: true})
	if err != nil {
		return err
	}
	_ = s.livekit.RemoveParticipant(ctx, call.LiveKitRoom, targetUserID.String())
	if room != "" {
		return s.cleanupRetired(ctx, callID, room)
	}
	return nil
}

func (s *CallService) GetCallByID(ctx context.Context, callID, userID uuid.UUID) (*models.Call, error) {
	call, err := s.callRepo.GetByID(ctx, callID)
	if err != nil {
		return nil, err
	}

	member, err := s.chatroomRepo.IsMember(ctx, call.ChatroomID, userID)
	if err != nil {
		return nil, err
	}
	if !member {
		return nil, ErrNotChatroomMember
	}

	// Command handlers only need the room ID for their notification.
	return call, nil
}

func (s *CallService) IsUserInCall(ctx context.Context, callID, userID uuid.UUID) (bool, error) {
	return s.callRepo.IsUserInCall(ctx, callID, userID)
}

func (s *CallService) GetLiveKitURL() string {
	return s.livekit.GetURL()
}
