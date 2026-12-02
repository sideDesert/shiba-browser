package handler

import (
	"encoding/json"
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"shiba/internal/middleware"
	"shiba/internal/nats"
	"shiba/internal/repository"
	"shiba/internal/service"
)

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

// GetActiveCall returns the active call for a chatroom
func (h *CallHandler) GetActiveCall(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		Error(w, http.StatusUnauthorized, "unauthorized", "user not authenticated")
		return
	}

	uid, err := uuid.Parse(userID)
	if err != nil {
		Error(w, http.StatusBadRequest, "invalid_id", "invalid user ID")
		return
	}

	chatroomID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		Error(w, http.StatusBadRequest, "invalid_chatroom_id", "invalid chatroom ID format")
		return
	}

	call, err := h.callService.GetActiveCall(r.Context(), chatroomID, uid)
	if err != nil {
		switch {
		case errors.Is(err, repository.ErrCallNotFound):
			Error(w, http.StatusNotFound, "no_active_call", "no active call in this chatroom")
		case errors.Is(err, service.ErrNotChatroomMember):
			Error(w, http.StatusForbidden, "not_member", "you are not a member of this chatroom")
		default:
			Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		}
		return
	}

	JSON(w, http.StatusOK, map[string]interface{}{
		"call":        call,
		"livekit_url": h.callService.GetLiveKitURL(),
	})
}

// StartCall starts a new call in a chatroom
func (h *CallHandler) StartCall(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		Error(w, http.StatusUnauthorized, "unauthorized", "user not authenticated")
		return
	}

	uid, err := uuid.Parse(userID)
	if err != nil {
		Error(w, http.StatusBadRequest, "invalid_id", "invalid user ID")
		return
	}

	chatroomID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		Error(w, http.StatusBadRequest, "invalid_chatroom_id", "invalid chatroom ID format")
		return
	}

	resp, err := h.callService.StartCall(r.Context(), chatroomID, uid)
	if err != nil {
		switch {
		case errors.Is(err, service.ErrCannotStartCall):
			Error(w, http.StatusForbidden, "forbidden", "only admins and master can start calls")
		case errors.Is(err, service.ErrNotChatroomMember):
			Error(w, http.StatusForbidden, "not_member", "you are not a member of this chatroom")
		case errors.Is(err, repository.ErrCallAlreadyActive):
			Error(w, http.StatusConflict, "call_exists", "a call is already active in this chatroom")
		default:
			Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		}
		return
	}

	// Publish call started event
	h.publisher.PublishCallStarted(chatroomID, resp.Call)

	JSON(w, http.StatusCreated, map[string]interface{}{
		"call":        resp.Call,
		"token":       resp.Token,
		"livekit_url": h.callService.GetLiveKitURL(),
	})
}

// JoinCall joins an existing call
func (h *CallHandler) JoinCall(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		Error(w, http.StatusUnauthorized, "unauthorized", "user not authenticated")
		return
	}

	uid, err := uuid.Parse(userID)
	if err != nil {
		Error(w, http.StatusBadRequest, "invalid_id", "invalid user ID")
		return
	}

	chatroomID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		Error(w, http.StatusBadRequest, "invalid_chatroom_id", "invalid chatroom ID format")
		return
	}

	resp, err := h.callService.JoinCall(r.Context(), chatroomID, uid)
	if err != nil {
		switch {
		case errors.Is(err, repository.ErrCallNotFound):
			Error(w, http.StatusNotFound, "no_active_call", "no active call in this chatroom")
		case errors.Is(err, service.ErrNotChatroomMember):
			Error(w, http.StatusForbidden, "not_member", "you are not a member of this chatroom")
		case errors.Is(err, repository.ErrUserBanned):
			Error(w, http.StatusForbidden, "banned", "you are banned from this chatroom")
		default:
			Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		}
		return
	}

	// Publish participant joined event
	h.publisher.PublishParticipantJoined(chatroomID, resp.Call.ID, uid)

	JSON(w, http.StatusOK, map[string]interface{}{
		"call":        resp.Call,
		"token":       resp.Token,
		"livekit_url": h.callService.GetLiveKitURL(),
	})
}

// LeaveCall leaves the current call
func (h *CallHandler) LeaveCall(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		Error(w, http.StatusUnauthorized, "unauthorized", "user not authenticated")
		return
	}

	uid, err := uuid.Parse(userID)
	if err != nil {
		Error(w, http.StatusBadRequest, "invalid_id", "invalid user ID")
		return
	}

	chatroomID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		Error(w, http.StatusBadRequest, "invalid_chatroom_id", "invalid chatroom ID format")
		return
	}

	// Get call ID before leaving for the event
	call, err := h.callService.GetActiveCall(r.Context(), chatroomID, uid)
	if err != nil {
		switch {
		case errors.Is(err, repository.ErrCallNotFound):
			Error(w, http.StatusNotFound, "no_active_call", "no active call in this chatroom")
		default:
			Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		}
		return
	}

	callID := call.ID

	err = h.callService.LeaveCall(r.Context(), chatroomID, uid)
	if err != nil {
		switch {
		case errors.Is(err, repository.ErrCallNotFound):
			Error(w, http.StatusNotFound, "no_active_call", "no active call in this chatroom")
		case errors.Is(err, repository.ErrNotInCall):
			Error(w, http.StatusBadRequest, "not_in_call", "you are not in this call")
		default:
			Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		}
		return
	}

	// Publish participant left event
	h.publisher.PublishParticipantLeft(chatroomID, callID, uid)

	JSON(w, http.StatusOK, map[string]string{"message": "left call"})
}

// EndCall ends the current call
func (h *CallHandler) EndCall(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		Error(w, http.StatusUnauthorized, "unauthorized", "user not authenticated")
		return
	}

	uid, err := uuid.Parse(userID)
	if err != nil {
		Error(w, http.StatusBadRequest, "invalid_id", "invalid user ID")
		return
	}

	chatroomID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		Error(w, http.StatusBadRequest, "invalid_chatroom_id", "invalid chatroom ID format")
		return
	}

	// Get call before ending for the event
	call, err := h.callService.GetActiveCall(r.Context(), chatroomID, uid)
	if err != nil {
		switch {
		case errors.Is(err, repository.ErrCallNotFound):
			Error(w, http.StatusNotFound, "no_active_call", "no active call in this chatroom")
		default:
			Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		}
		return
	}

	callID := call.ID

	// Stop browser container first if active
	if h.containerService != nil {
		_ = h.containerService.StopBrowserInternal(r.Context(), callID)
	}

	err = h.callService.EndCall(r.Context(), callID, uid)
	if err != nil {
		switch {
		case errors.Is(err, repository.ErrCallNotFound):
			Error(w, http.StatusNotFound, "no_active_call", "no active call in this chatroom")
		case errors.Is(err, service.ErrCannotEndCall):
			Error(w, http.StatusForbidden, "forbidden", "only the call starter, admins, or master can end the call")
		default:
			Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		}
		return
	}

	// Publish call ended event
	h.publisher.PublishCallEnded(chatroomID, callID)

	JSON(w, http.StatusOK, map[string]string{"message": "call ended"})
}

// MuteParticipant mutes/unmutes a participant
func (h *CallHandler) MuteParticipant(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		Error(w, http.StatusUnauthorized, "unauthorized", "user not authenticated")
		return
	}

	uid, err := uuid.Parse(userID)
	if err != nil {
		Error(w, http.StatusBadRequest, "invalid_id", "invalid user ID")
		return
	}

	callID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		Error(w, http.StatusBadRequest, "invalid_call_id", "invalid call ID format")
		return
	}

	targetUID, err := uuid.Parse(chi.URLParam(r, "uid"))
	if err != nil {
		Error(w, http.StatusBadRequest, "invalid_user_id", "invalid user ID format")
		return
	}

	var input struct {
		Muted bool `json:"muted"`
	}
	if err := json.NewDecoder(r.Body).Decode(&input); err != nil {
		Error(w, http.StatusBadRequest, "invalid_request", "invalid JSON body")
		return
	}

	// Get call for chatroom ID
	call, err := h.callService.GetCallByID(r.Context(), callID, uid)
	if err != nil {
		switch {
		case errors.Is(err, repository.ErrCallNotFound):
			Error(w, http.StatusNotFound, "call_not_found", "call not found")
		default:
			Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		}
		return
	}

	err = h.callService.MuteParticipant(r.Context(), callID, targetUID, uid, input.Muted)
	if err != nil {
		switch {
		case errors.Is(err, repository.ErrCallNotFound):
			Error(w, http.StatusNotFound, "call_not_found", "call not found")
		case errors.Is(err, repository.ErrNotInCall):
			Error(w, http.StatusBadRequest, "not_in_call", "target user is not in this call")
		case errors.Is(err, service.ErrCannotMuteInCall):
			Error(w, http.StatusForbidden, "forbidden", "insufficient permissions")
		case errors.Is(err, service.ErrCannotMuteSelf):
			Error(w, http.StatusBadRequest, "invalid_request", "cannot admin-mute yourself")
		default:
			Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		}
		return
	}

	// Publish participant muted event
	h.publisher.PublishParticipantMuted(call.ChatroomID, callID, targetUID, input.Muted)

	action := "muted"
	if !input.Muted {
		action = "unmuted"
	}
	JSON(w, http.StatusOK, map[string]string{"message": "participant " + action})
}

// KickFromCall removes a participant from the call
func (h *CallHandler) KickFromCall(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		Error(w, http.StatusUnauthorized, "unauthorized", "user not authenticated")
		return
	}

	uid, err := uuid.Parse(userID)
	if err != nil {
		Error(w, http.StatusBadRequest, "invalid_id", "invalid user ID")
		return
	}

	callID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		Error(w, http.StatusBadRequest, "invalid_call_id", "invalid call ID format")
		return
	}

	targetUID, err := uuid.Parse(chi.URLParam(r, "uid"))
	if err != nil {
		Error(w, http.StatusBadRequest, "invalid_user_id", "invalid user ID format")
		return
	}

	// Get call for chatroom ID
	call, err := h.callService.GetCallByID(r.Context(), callID, uid)
	if err != nil {
		switch {
		case errors.Is(err, repository.ErrCallNotFound):
			Error(w, http.StatusNotFound, "call_not_found", "call not found")
		default:
			Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		}
		return
	}

	err = h.callService.KickFromCall(r.Context(), callID, targetUID, uid)
	if err != nil {
		switch {
		case errors.Is(err, repository.ErrCallNotFound):
			Error(w, http.StatusNotFound, "call_not_found", "call not found")
		case errors.Is(err, repository.ErrNotInCall):
			Error(w, http.StatusBadRequest, "not_in_call", "target user is not in this call")
		case errors.Is(err, service.ErrCannotKickFromCall):
			Error(w, http.StatusForbidden, "forbidden", "insufficient permissions")
		default:
			Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		}
		return
	}

	// Publish participant left event (kicked)
	h.publisher.PublishParticipantLeft(call.ChatroomID, callID, targetUID)

	JSON(w, http.StatusOK, map[string]string{"message": "participant kicked"})
}

// Browser Container Endpoints

// StartBrowser starts the browser container (master only)
func (h *CallHandler) StartBrowser(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		Error(w, http.StatusUnauthorized, "unauthorized", "user not authenticated")
		return
	}

	uid, err := uuid.Parse(userID)
	if err != nil {
		Error(w, http.StatusBadRequest, "invalid_id", "invalid user ID")
		return
	}

	callID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		Error(w, http.StatusBadRequest, "invalid_call_id", "invalid call ID format")
		return
	}

	// Get call for chatroom ID
	call, err := h.callService.GetCallByID(r.Context(), callID, uid)
	if err != nil {
		switch {
		case errors.Is(err, repository.ErrCallNotFound):
			Error(w, http.StatusNotFound, "call_not_found", "call not found")
		default:
			Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		}
		return
	}

	container, err := h.containerService.StartBrowser(r.Context(), callID, uid)
	if err != nil {
		switch {
		case errors.Is(err, service.ErrCannotControlBrowser):
			Error(w, http.StatusForbidden, "forbidden", "only the chatroom master can control the browser")
		case errors.Is(err, repository.ErrBrowserAlreadyActive):
			Error(w, http.StatusConflict, "browser_exists", "browser is already active")
		case errors.Is(err, service.ErrContainerStartFailed):
			Error(w, http.StatusInternalServerError, "container_error", "failed to start browser container")
		default:
			Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		}
		return
	}

	// Publish browser started event
	h.publisher.PublishBrowserStarted(call.ChatroomID, callID, container)

	JSON(w, http.StatusCreated, map[string]interface{}{
		"container": container,
	})
}

// StopBrowser stops the browser container (master only)
func (h *CallHandler) StopBrowser(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		Error(w, http.StatusUnauthorized, "unauthorized", "user not authenticated")
		return
	}

	uid, err := uuid.Parse(userID)
	if err != nil {
		Error(w, http.StatusBadRequest, "invalid_id", "invalid user ID")
		return
	}

	callID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		Error(w, http.StatusBadRequest, "invalid_call_id", "invalid call ID format")
		return
	}

	// Get call for chatroom ID
	call, err := h.callService.GetCallByID(r.Context(), callID, uid)
	if err != nil {
		switch {
		case errors.Is(err, repository.ErrCallNotFound):
			Error(w, http.StatusNotFound, "call_not_found", "call not found")
		default:
			Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		}
		return
	}

	err = h.containerService.StopBrowser(r.Context(), callID, uid)
	if err != nil {
		switch {
		case errors.Is(err, service.ErrCannotControlBrowser):
			Error(w, http.StatusForbidden, "forbidden", "only the chatroom master can control the browser")
		case errors.Is(err, repository.ErrBrowserNotActive):
			Error(w, http.StatusNotFound, "no_browser", "no active browser")
		default:
			Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		}
		return
	}

	// Publish browser stopped event
	h.publisher.PublishBrowserStopped(call.ChatroomID, callID)

	JSON(w, http.StatusOK, map[string]string{"message": "browser stopped"})
}

// GetBrowserStatus returns the current browser status
func (h *CallHandler) GetBrowserStatus(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		Error(w, http.StatusUnauthorized, "unauthorized", "user not authenticated")
		return
	}

	uid, err := uuid.Parse(userID)
	if err != nil {
		Error(w, http.StatusBadRequest, "invalid_id", "invalid user ID")
		return
	}

	callID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		Error(w, http.StatusBadRequest, "invalid_call_id", "invalid call ID format")
		return
	}

	status, err := h.containerService.GetBrowserStatus(r.Context(), callID, uid)
	if err != nil {
		switch {
		case errors.Is(err, repository.ErrCallNotFound):
			Error(w, http.StatusNotFound, "call_not_found", "call not found")
		case errors.Is(err, service.ErrNotChatroomMember):
			Error(w, http.StatusForbidden, "not_member", "you are not a member of this chatroom")
		default:
			Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		}
		return
	}

	JSON(w, http.StatusOK, status)
}
