package handler

import (
	"context"
	"errors"
	"net/http"
	"time"

	"github.com/google/uuid"

	"shiba/internal/nats"
	"shiba/internal/repository"
	"shiba/internal/service"
)

var (
	noActiveCall    = failure{repository.ErrCallNotFound, http.StatusNotFound, "no_active_call", "no active call in this chatroom"}
	notCallMember   = failure{service.ErrNotChatroomMember, http.StatusForbidden, "not_member", "you are not a member of this chatroom"}
	missingCall     = failure{repository.ErrCallNotFound, http.StatusNotFound, "call_not_found", "call not found"}
	targetNotInCall = failure{repository.ErrNotInCall, http.StatusBadRequest, "not_in_call", "target user is not in this call"}
)

// Call services can wrap errors. Room and message routes match exact sentinels.
func callFailed(w http.ResponseWriter, err error, cases ...failure) bool {
	if err == nil {
		return false
	}
	for _, c := range cases {
		if errors.Is(err, c.cause) {
			Error(w, c.status, c.code, c.message)
			return true
		}
	}
	return failed(w, err)
}

type CallHandler struct {
	callService      *service.CallService
	containerService *service.ContainerService
	publisher        *nats.Publisher
}

func NewCallHandler(
	callService *service.CallService,
	containerService *service.ContainerService,
	publisher *nats.Publisher,
) *CallHandler {
	return &CallHandler{
		callService:      callService,
		containerService: containerService,
		publisher:        publisher,
	}
}

func (h *CallHandler) GetActiveCall(w http.ResponseWriter, r *http.Request) {
	uid, chatroomID, ok := chatroomRoute(w, r)
	if !ok {
		return
	}

	call, err := h.callService.GetScreening(r.Context(), chatroomID, uid)
	if callFailed(w, err, noActiveCall, notCallMember) {
		return
	}

	JSON(w, http.StatusOK, map[string]interface{}{
		"call":        call,
		"livekit_url": h.callService.GetLiveKitURL(),
	})
}

func (h *CallHandler) StartCall(w http.ResponseWriter, r *http.Request) {
	uid, chatroomID, ok := chatroomRoute(w, r)
	if !ok {
		return
	}

	resp, err := h.callService.StartCall(r.Context(), chatroomID, uid)
	if callFailed(w, err,
		failure{service.ErrCannotStartCall, http.StatusForbidden, "forbidden", "you cannot start a call in this room"},
		notCallMember,
		failure{repository.ErrCallAlreadyActive, http.StatusConflict, "call_exists", "a call is already active in this chatroom"},
	) {
		return
	}

	h.publisher.PublishCallStarted(chatroomID, resp.Call)

	JSON(w, http.StatusCreated, map[string]interface{}{
		"call":        resp.Call,
		"token":       resp.Token,
		"livekit_url": h.callService.GetLiveKitURL(),
	})
}

func (h *CallHandler) JoinCall(w http.ResponseWriter, r *http.Request) {
	uid, chatroomID, ok := chatroomRoute(w, r)
	if !ok {
		return
	}

	resp, err := h.callService.JoinCall(r.Context(), chatroomID, uid)
	if callFailed(w, err, noActiveCall, notCallMember, roomBan) {
		return
	}

	h.publisher.PublishParticipantJoined(chatroomID, resp.Call.ID, uid)

	JSON(w, http.StatusOK, map[string]interface{}{
		"call":        resp.Call,
		"token":       resp.Token,
		"livekit_url": h.callService.GetLiveKitURL(),
	})
}

func (h *CallHandler) LeaveCall(w http.ResponseWriter, r *http.Request) {
	uid, chatroomID, ok := chatroomRoute(w, r)
	if !ok {
		return
	}

	// Get call ID before leaving for the event
	call, err := h.callService.GetActiveCall(r.Context(), chatroomID, uid)
	if callFailed(w, err, noActiveCall) {
		return
	}

	callID := call.ID

	if expected := r.URL.Query().Get("call_id"); expected != "" && expected != callID.String() {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	err = h.callService.LeaveCall(r.Context(), callID, uid)
	if callFailed(w, err,
		noActiveCall,
		failure{repository.ErrNotInCall, http.StatusBadRequest, "not_in_call", "you are not in this call"},
	) {
		return
	}

	h.publisher.PublishParticipantLeft(chatroomID, callID, uid)

	confirmation(w, "left call")
}

func (h *CallHandler) EndCall(w http.ResponseWriter, r *http.Request) {
	uid, chatroomID, ok := chatroomRoute(w, r)
	if !ok {
		return
	}

	// Get call before ending for the event
	call, err := h.callService.GetActiveCall(r.Context(), chatroomID, uid)
	if callFailed(w, err, noActiveCall) {
		return
	}

	callID := call.ID

	err = h.callService.EndCall(r.Context(), callID, uid)
	if callFailed(w, err,
		noActiveCall,
		failure{service.ErrCannotEndCall, http.StatusForbidden, "forbidden", "only admins can end the call"},
	) {
		return
	}

	h.publisher.PublishCallEnded(chatroomID, callID)

	confirmation(w, "call ended")
}

func (h *CallHandler) MuteParticipant(w http.ResponseWriter, r *http.Request) {
	uid, callID, targetUID, ok := targetRoute(w, r, callRoute)
	if !ok {
		return
	}

	var input struct {
		Muted bool `json:"muted"`
	}
	if !decodeJSON(w, r, &input) {
		return
	}

	call, err := h.callService.GetCallByID(r.Context(), callID, uid)
	if callFailed(w, err, missingCall) {
		return
	}

	err = h.callService.MuteParticipant(r.Context(), callID, targetUID, uid, input.Muted)
	if callFailed(w, err,
		missingCall,
		targetNotInCall,
		failure{service.ErrCannotMuteInCall, http.StatusForbidden, "forbidden", "insufficient permissions"},
		failure{service.ErrCannotMuteSelf, http.StatusBadRequest, "invalid_request", "cannot admin-mute yourself"},
	) {
		return
	}

	h.publisher.PublishParticipantMuted(call.ChatroomID, callID, targetUID, input.Muted)

	action := "muted"
	if !input.Muted {
		action = "unmuted"
	}
	confirmation(w, "participant "+action)
}

func (h *CallHandler) KickFromCall(w http.ResponseWriter, r *http.Request) {
	uid, callID, targetUID, ok := targetRoute(w, r, callRoute)
	if !ok {
		return
	}

	call, err := h.callService.GetCallByID(r.Context(), callID, uid)
	if callFailed(w, err, missingCall) {
		return
	}

	err = h.callService.KickFromCall(r.Context(), callID, targetUID, uid)
	if callFailed(w, err,
		missingCall,
		targetNotInCall,
		failure{service.ErrCannotKickFromCall, http.StatusForbidden, "forbidden", "insufficient permissions"},
	) {
		return
	}

	h.publisher.PublishParticipantLeft(call.ChatroomID, callID, targetUID)

	confirmation(w, "participant kicked")
}

// The frontend proxy times out after 10s. Leave room for bounded rollback
// and the response. Scheduling and image pulls happen outside this request.
const browserCommandTimeout = 7 * time.Second

func browserCommandError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, repository.ErrCallNotFound):
		Error(w, 404, "call_not_found", "call not found")
	case errors.Is(err, service.ErrCannotControlBrowser), errors.Is(err, service.ErrNotChatroomMember):
		Error(w, 403, "forbidden", "you can only control your own browser")
	case errors.Is(err, repository.ErrBrowserBusy):
		Error(w, 409, "browser_busy", "Another browser operation is in progress. Try again shortly.")
	case errors.Is(err, service.ErrBrowserChanged):
		Error(w, 409, "browser_changed", "The shared browser changed or closed. Check the current browser before stopping it.")
	default:
		Error(w, 503, "browser_unavailable", "Could not confirm the browser operation. Check the call before trying again.")
	}
}

// The publisher can observe track readiness after browser launch. Send only
// a refresh hint: clients still read the authoritative LiveKit presence.
func (h *CallHandler) ScreeningChanged(w http.ResponseWriter, r *http.Request) {
	uid, callID, ok := callRoute(w, r)
	if !ok {
		return
	}
	call, err := h.callService.GetCallByID(r.Context(), callID, uid)
	if errors.Is(err, repository.ErrCallNotFound) || errors.Is(err, service.ErrNotChatroomMember) || (err == nil && !call.IsActive) {
		Error(w, 404, "no_active_call", "no active call")
		return
	}
	if err != nil {
		Error(w, 500, "internal_error", "could not verify call")
		return
	}
	joined, err := h.callService.IsUserInCall(r.Context(), callID, uid)
	if err != nil {
		Error(w, 500, "internal_error", "could not verify participant")
		return
	}
	if !joined {
		Error(w, 403, "not_in_call", "not in call")
		return
	}
	h.publisher.PublishScreeningChanged(call.ChatroomID)
	w.WriteHeader(http.StatusNoContent)
}

func (h *CallHandler) StartBrowser(w http.ResponseWriter, r *http.Request) {
	uid, callID, ok := callRoute(w, r)
	if !ok {
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), browserCommandTimeout)
	defer cancel()
	container, err := h.containerService.StartBrowser(ctx, callID, uid, r.Header.Get("X-Browser-Revision"))
	if err != nil {
		switch {
		case errors.Is(err, service.ErrBrowserInUse):
			Error(w, 409, "browser_in_use", "Your browser is already running in another room. Stop it there first.")
		case errors.Is(err, service.ErrProfileUnavailable):
			Error(w, 409, "profile_unavailable", "Your browser profile is unavailable. Try again shortly.")
		case errors.Is(err, service.ErrBrowserAlreadyActive):
			Error(w, http.StatusConflict, "browser_exists", "browser is already active")
		case errors.Is(err, service.ErrContainerStartFailed):
			Error(w, http.StatusInternalServerError, "container_error", "failed to start browser container")
		default:
			browserCommandError(w, err)
		}
		return
	}

	h.publisher.PublishBrowserStarted(container.ChatroomID, callID, container)

	JSON(w, http.StatusCreated, map[string]interface{}{
		"container": container,
	})
}

func (h *CallHandler) StopBrowser(w http.ResponseWriter, r *http.Request) {
	uid, callID, ok := callRoute(w, r)
	if !ok {
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), browserCommandTimeout)
	defer cancel()
	call, err := h.callService.GetCallByID(ctx, callID, uid)
	if err != nil {
		browserCommandError(w, err)
		return
	}

	var attempt string
	if values := r.Header.Values("X-Browser-Attempt"); len(values) != 0 {
		id, parseErr := uuid.Parse(values[0])
		if len(values) != 1 || parseErr != nil || id == uuid.Nil || id.String() != values[0] {
			Error(w, 400, "invalid_browser_attempt", "Invalid browser attempt.")
			return
		}
		attempt = values[0]
	}
	err = h.containerService.StopBrowserAttempt(ctx, callID, uid, attempt)
	if err != nil {
		browserCommandError(w, err)
		return
	}

	h.publisher.PublishBrowserStopped(call.ChatroomID, callID)

	confirmation(w, "browser stop requested")
}

func (h *CallHandler) GetBrowserStatus(w http.ResponseWriter, r *http.Request) {
	uid, callID, ok := callRoute(w, r)
	if !ok {
		return
	}

	status, err := h.containerService.GetBrowserStatus(r.Context(), callID, uid)
	if callFailed(w, err, missingCall, notCallMember) {
		return
	}

	JSON(w, http.StatusOK, status)
}

func (h *CallHandler) UserBrowserStatus(w http.ResponseWriter, r *http.Request) {
	uid, ok := authenticatedUser(w, r)
	if !ok {
		return
	}
	status, err := h.containerService.UserBrowserStatus(r.Context(), uid)
	if err != nil {
		Error(w, 503, "browser_unavailable", "Could not get browser status.")
		return
	}
	JSON(w, http.StatusOK, status)
}

func (h *CallHandler) DeleteUserData(account bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		uid, ok := authenticatedUser(w, r)
		if !ok {
			return
		}
		err := h.containerService.DeleteUserData(r.Context(), uid, account)
		switch {
		case errors.Is(err, repository.ErrOwnsRooms):
			Error(w, 409, "owns_rooms", err.Error())
		case errors.Is(err, repository.ErrUserNotFound):
			Error(w, 404, "not_found", "Account not found.")
		case err != nil:
			Error(w, 503, "deletion_failed", "Could not complete deletion. Please retry.")
		default:
			w.WriteHeader(http.StatusNoContent)
		}
	}
}
