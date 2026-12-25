package handler

import (
	"encoding/json"
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"shiba/internal/middleware"
	"shiba/internal/models"
	"shiba/internal/nats"
	"shiba/internal/repository"
	"shiba/internal/service"
)

type ChatroomHandler struct {
	chatroomService *service.ChatroomService
	publisher       *nats.Publisher
}

func NewChatroomHandler(chatroomService *service.ChatroomService, publisher *nats.Publisher) *ChatroomHandler {
	return &ChatroomHandler{
		chatroomService: chatroomService,
		publisher:       publisher,
	}
}

func (h *ChatroomHandler) membershipChanged(id uuid.UUID) {
	if h.publisher != nil {
		h.publisher.PublishMembershipChanged(id)
	}
}

func (h *ChatroomHandler) List(w http.ResponseWriter, r *http.Request) {
	uid, ok := authenticatedUser(w, r)
	if !ok {
		return
	}

	chatrooms, err := h.chatroomService.GetUserChatrooms(r.Context(), uid)
	if err != nil {
		Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		return
	}

	if chatrooms == nil {
		chatrooms = []*models.Chatroom{}
	}

	JSON(w, http.StatusOK, map[string]interface{}{
		"chatrooms": chatrooms,
		"count":     len(chatrooms),
	})
}

func (h *ChatroomHandler) Create(w http.ResponseWriter, r *http.Request) {
	uid, ok := authenticatedUser(w, r)
	if !ok {
		return
	}

	var input models.CreateChatroomInput
	if !decodeJSON(w, r, &input) {
		return
	}

	if input.Name == "" {
		Error(w, http.StatusBadRequest, "missing_name", "name is required")
		return
	}

	if len(input.Name) > 100 {
		Error(w, http.StatusBadRequest, "invalid_name", "name must be 100 characters or less")
		return
	}

	chatroom, err := h.chatroomService.Create(r.Context(), &input, uid)
	if err != nil {
		Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		return
	}

	JSON(w, http.StatusCreated, chatroom)
}

func (h *ChatroomHandler) Get(w http.ResponseWriter, r *http.Request) {
	uid, ok := authenticatedUser(w, r)
	if !ok {
		return
	}

	chatroomID, ok := routeID(w, r, "id", "invalid_chatroom_id", "invalid chatroom ID format")
	if !ok {
		return
	}

	chatroom, err := h.chatroomService.GetByID(r.Context(), chatroomID, uid)
	if err != nil {
		switch err {
		case repository.ErrChatroomNotFound:
			Error(w, http.StatusNotFound, "not_found", "chatroom not found")
		case repository.ErrUserBanned:
			Error(w, http.StatusForbidden, "banned", "you are banned from this chatroom")
		default:
			Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		}
		return
	}

	JSON(w, http.StatusOK, chatroom)
}

func (h *ChatroomHandler) Update(w http.ResponseWriter, r *http.Request) {
	uid, ok := authenticatedUser(w, r)
	if !ok {
		return
	}

	chatroomID, ok := routeID(w, r, "id", "invalid_chatroom_id", "invalid chatroom ID format")
	if !ok {
		return
	}

	var input models.UpdateChatroomInput
	if !decodeJSON(w, r, &input) {
		return
	}

	if input.Name != nil && len(*input.Name) > 100 {
		Error(w, http.StatusBadRequest, "invalid_name", "name must be 100 characters or less")
		return
	}

	chatroom, err := h.chatroomService.Update(r.Context(), chatroomID, uid, &input)
	if err != nil {
		switch err {
		case repository.ErrChatroomNotFound, repository.ErrMemberNotFound:
			Error(w, http.StatusNotFound, "not_found", "chatroom not found")
		case repository.ErrInsufficientRole:
			Error(w, http.StatusForbidden, "forbidden", "insufficient permissions")
		default:
			Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		}
		return
	}

	JSON(w, http.StatusOK, chatroom)
}

func (h *ChatroomHandler) Delete(w http.ResponseWriter, r *http.Request) {
	uid, ok := authenticatedUser(w, r)
	if !ok {
		return
	}

	chatroomID, ok := routeID(w, r, "id", "invalid_chatroom_id", "invalid chatroom ID format")
	if !ok {
		return
	}

	err := h.chatroomService.Delete(r.Context(), chatroomID, uid)
	if err != nil {
		switch err {
		case repository.ErrChatroomNotFound, repository.ErrMemberNotFound:
			Error(w, http.StatusNotFound, "not_found", "chatroom not found")
		case repository.ErrInsufficientRole:
			Error(w, http.StatusForbidden, "forbidden", "only admins can delete the chatroom")
		default:
			Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		}
		return
	}

	if h.publisher != nil {
		h.publisher.PublishChatroomDeleted(chatroomID, "deleted by an admin")
	}
	JSON(w, http.StatusOK, map[string]string{"message": "chatroom deleted"})
}

func (h *ChatroomHandler) Join(w http.ResponseWriter, r *http.Request) {
	uid, ok := authenticatedUser(w, r)
	if !ok {
		return
	}

	code := chi.URLParam(r, "code")
	if code == "" {
		Error(w, http.StatusBadRequest, "missing_code", "invite code is required")
		return
	}

	chatroom, err := h.chatroomService.JoinByInviteCode(r.Context(), code, uid)
	if err != nil {
		switch err {
		case repository.ErrInvalidInviteCode:
			Error(w, http.StatusNotFound, "invalid_code", "invalid invite code")
		case repository.ErrUserBanned:
			Error(w, http.StatusForbidden, "banned", "you are banned from this chatroom")
		default:
			Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		}
		return
	}

	h.membershipChanged(chatroom.ID)
	JSON(w, http.StatusOK, chatroom)
}

func (h *ChatroomHandler) Leave(w http.ResponseWriter, r *http.Request) {
	uid, ok := authenticatedUser(w, r)
	if !ok {
		return
	}

	chatroomID, ok := routeID(w, r, "id", "invalid_chatroom_id", "invalid chatroom ID format")
	if !ok {
		return
	}

	err := h.chatroomService.Leave(r.Context(), chatroomID, uid)
	if err != nil {
		switch err {
		case repository.ErrMemberNotFound:
			Error(w, http.StatusNotFound, "not_found", "you are not a member")
		case repository.ErrCannotLeaveMaster:
			Error(w, http.StatusBadRequest, "cannot_leave", "Make another member an admin before leaving.")
		default:
			Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		}
		return
	}

	h.membershipChanged(chatroomID)
	JSON(w, http.StatusOK, map[string]string{"message": "left chatroom"})
}

func (h *ChatroomHandler) GetInvite(w http.ResponseWriter, r *http.Request) {
	uid, ok := authenticatedUser(w, r)
	if !ok {
		return
	}
	id, ok := routeID(w, r, "id", "invalid_chatroom_id", "invalid chatroom ID format")
	if !ok {
		return
	}

	w.Header().Set("Cache-Control", "private, no-store")
	code, err := h.chatroomService.GetInviteCode(r.Context(), id, uid)
	if errors.Is(err, repository.ErrInsufficientRole) {
		Error(w, http.StatusForbidden, "forbidden", "insufficient permissions")
		return
	}
	if err != nil {
		Error(w, http.StatusInternalServerError, "internal_error", "could not fetch invite")
		return
	}
	JSON(w, http.StatusOK, map[string]string{"invite_code": code})
}

func (h *ChatroomHandler) RegenerateInvite(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	uid, ok := authenticatedUser(w, r)
	if !ok {
		return
	}

	chatroomID, ok := routeID(w, r, "id", "invalid_chatroom_id", "invalid chatroom ID format")
	if !ok {
		return
	}

	code, err := h.chatroomService.RegenerateInviteCode(r.Context(), chatroomID, uid)
	if err != nil {
		switch err {
		case repository.ErrMemberNotFound:
			Error(w, http.StatusNotFound, "not_found", "chatroom not found")
		case repository.ErrInsufficientRole:
			Error(w, http.StatusForbidden, "forbidden", "insufficient permissions")
		default:
			Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		}
		return
	}

	JSON(w, http.StatusOK, map[string]string{"invite_code": code})
}

func (h *ChatroomHandler) AddFriends(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		Error(w, http.StatusUnauthorized, "unauthorized", "user not authenticated")
		return
	}
	actor, actorErr := uuid.Parse(userID)
	room, roomErr := uuid.Parse(chi.URLParam(r, "id"))
	if actorErr != nil || roomErr != nil {
		Error(w, http.StatusBadRequest, "invalid_id", "Select a valid room.")
		return
	}
	var input struct {
		FriendIDs []uuid.UUID `json:"friend_ids"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&input); err != nil || len(input.FriendIDs) == 0 || len(input.FriendIDs) > 50 {
		Error(w, http.StatusBadRequest, "invalid_request", "Select between 1 and 50 friends.")
		return
	}
	added, err := h.chatroomService.AddFriends(r.Context(), room, actor, input.FriendIDs)
	switch {
	case errors.Is(err, repository.ErrInsufficientRole):
		Error(w, http.StatusForbidden, "forbidden", "Only admins can add friends.")
	case err != nil:
		Error(w, http.StatusInternalServerError, "internal_error", "Couldn’t add friends.")
	default:
		if added > 0 {
			h.membershipChanged(room)
		}
		JSON(w, http.StatusOK, map[string]int{"added": added})
	}
}

func (h *ChatroomHandler) ListMembers(w http.ResponseWriter, r *http.Request) {
	uid, ok := authenticatedUser(w, r)
	if !ok {
		return
	}

	chatroomID, ok := routeID(w, r, "id", "invalid_chatroom_id", "invalid chatroom ID format")
	if !ok {
		return
	}

	members, err := h.chatroomService.GetMembers(r.Context(), chatroomID, uid)
	if err != nil {
		switch err {
		case repository.ErrMemberNotFound:
			Error(w, http.StatusNotFound, "not_found", "chatroom not found or you are not a member")
		default:
			Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		}
		return
	}

	if members == nil {
		members = []*models.ChatroomMember{}
	}

	JSON(w, http.StatusOK, map[string]interface{}{
		"members": members,
		"count":   len(members),
	})
}

func (h *ChatroomHandler) UpdateMemberRole(w http.ResponseWriter, r *http.Request) {
	uid, ok := authenticatedUser(w, r)
	if !ok {
		return
	}

	chatroomID, ok := routeID(w, r, "id", "invalid_chatroom_id", "invalid chatroom ID format")
	if !ok {
		return
	}

	targetUID, ok := routeID(w, r, "uid", "invalid_user_id", "invalid user ID format")
	if !ok {
		return
	}

	var input models.UpdateMemberRoleInput
	if !decodeJSON(w, r, &input) {
		return
	}

	if !input.Role.IsValid() || input.Role == models.RoleMaster {
		Error(w, http.StatusBadRequest, "invalid_role", "role must be 'admin' or 'member'")
		return
	}

	err := h.chatroomService.UpdateMemberRole(r.Context(), chatroomID, targetUID, uid, input.Role)
	if err != nil {
		switch err {
		case repository.ErrMemberNotFound:
			Error(w, http.StatusNotFound, "not_found", "member not found")
		case repository.ErrInsufficientRole:
			Error(w, http.StatusForbidden, "forbidden", "insufficient permissions")
		case repository.ErrCannotRemoveMaster:
			Error(w, http.StatusBadRequest, "invalid_request", "cannot demote the last admin")
		default:
			Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		}
		return
	}

	h.membershipChanged(chatroomID)
	JSON(w, http.StatusOK, map[string]string{"message": "role updated"})
}

func (h *ChatroomHandler) KickMember(w http.ResponseWriter, r *http.Request) {
	uid, ok := authenticatedUser(w, r)
	if !ok {
		return
	}

	chatroomID, ok := routeID(w, r, "id", "invalid_chatroom_id", "invalid chatroom ID format")
	if !ok {
		return
	}

	targetUID, ok := routeID(w, r, "uid", "invalid_user_id", "invalid user ID format")
	if !ok {
		return
	}

	err := h.chatroomService.KickMember(r.Context(), chatroomID, targetUID, uid)
	if err != nil {
		switch err {
		case repository.ErrMemberNotFound:
			Error(w, http.StatusNotFound, "not_found", "member not found")
		case repository.ErrInsufficientRole:
			Error(w, http.StatusForbidden, "forbidden", "insufficient permissions")
		case repository.ErrCannotRemoveMaster:
			Error(w, http.StatusBadRequest, "invalid_request", "cannot remove the last admin")
		default:
			Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		}
		return
	}

	h.membershipChanged(chatroomID)
	JSON(w, http.StatusOK, map[string]string{"message": "member kicked"})
}

func (h *ChatroomHandler) BanMember(w http.ResponseWriter, r *http.Request) {
	uid, ok := authenticatedUser(w, r)
	if !ok {
		return
	}

	chatroomID, ok := routeID(w, r, "id", "invalid_chatroom_id", "invalid chatroom ID format")
	if !ok {
		return
	}

	targetUID, ok := routeID(w, r, "uid", "invalid_user_id", "invalid user ID format")
	if !ok {
		return
	}

	err := h.chatroomService.BanMember(r.Context(), chatroomID, targetUID, uid)
	if err != nil {
		switch err {
		case repository.ErrMemberNotFound:
			Error(w, http.StatusNotFound, "not_found", "member not found")
		case repository.ErrInsufficientRole:
			Error(w, http.StatusForbidden, "forbidden", "insufficient permissions")
		case repository.ErrCannotRemoveMaster:
			Error(w, http.StatusBadRequest, "invalid_request", "cannot ban the last admin")
		default:
			Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		}
		return
	}

	h.membershipChanged(chatroomID)
	JSON(w, http.StatusOK, map[string]string{"message": "member banned"})
}

func (h *ChatroomHandler) LeaveWithReconciliation(w http.ResponseWriter, r *http.Request) {
	uid, ok := authenticatedUser(w, r)
	if !ok {
		return
	}
	chatroomID, ok := routeID(w, r, "id", "invalid_chatroom_id", "invalid chatroom ID format")
	if !ok {
		return
	}
	result, err := h.chatroomService.LeaveWithReconciliation(r.Context(), chatroomID, uid)
	if err != nil {
		switch {
		case errors.Is(err, repository.ErrMemberNotFound):
			message := "you are not a member"
			Error(w, http.StatusNotFound, "not_found", message)
		case errors.Is(err, repository.ErrCannotLeaveMaster):
			Error(w, http.StatusConflict, "handoff_required", "Make another member an admin before leaving.")
		case errors.Is(err, repository.ErrInsufficientRole):
			Error(w, http.StatusForbidden, "forbidden", "Insufficient permissions.")
		case errors.Is(err, repository.ErrUserBanned):
			Error(w, http.StatusForbidden, "banned", "you are banned from this chatroom")
		default:
			Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		}
		return
	}

	if h.publisher != nil {
		h.publisher.PublishMemberLeft(chatroomID, uid)
	}
	JSON(w, http.StatusOK, result)
}

func (h *ChatroomHandler) Invitations(w http.ResponseWriter, r *http.Request) {
	uid, ok := authenticatedUser(w, r)
	if !ok {
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	items, err := h.chatroomService.Invitations(r.Context(), uid, r.URL.Query().Get("origin"))
	if err != nil {
		Error(w, 500, "invitations_unavailable", "Could not load room invitations.")
		return
	}
	JSON(w, 200, items)
}
