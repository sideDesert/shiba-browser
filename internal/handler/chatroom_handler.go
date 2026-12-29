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

var (
	missingRoom    = failure{repository.ErrChatroomNotFound, http.StatusNotFound, "not_found", "chatroom not found"}
	roomBan        = failure{repository.ErrUserBanned, http.StatusForbidden, "banned", "you are banned from this chatroom"}
	hiddenRoom     = failure{repository.ErrMemberNotFound, http.StatusNotFound, "not_found", "chatroom not found"}
	roomPermission = failure{repository.ErrInsufficientRole, http.StatusForbidden, "forbidden", "insufficient permissions"}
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
	if failed(w, err) {
		return
	}

	JSON(w, http.StatusOK, struct {
		Chatrooms []*models.Chatroom `json:"chatrooms"`
		Count     int                `json:"count"`
	}{array(chatrooms), len(chatrooms)})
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
	if failed(w, err) {
		return
	}

	JSON(w, http.StatusCreated, chatroom)
}

func (h *ChatroomHandler) Get(w http.ResponseWriter, r *http.Request) {
	uid, chatroomID, ok := chatroomRoute(w, r)
	if !ok {
		return
	}

	chatroom, err := h.chatroomService.GetByID(r.Context(), chatroomID, uid)
	if failed(w, err, missingRoom, roomBan) {
		return
	}

	JSON(w, http.StatusOK, chatroom)
}

func (h *ChatroomHandler) Update(w http.ResponseWriter, r *http.Request) {
	uid, chatroomID, ok := chatroomRoute(w, r)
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
	if failed(w, err, missingRoom, hiddenRoom, roomPermission) {
		return
	}

	JSON(w, http.StatusOK, chatroom)
}

func (h *ChatroomHandler) Delete(w http.ResponseWriter, r *http.Request) {
	uid, chatroomID, ok := chatroomRoute(w, r)
	if !ok {
		return
	}

	err := h.chatroomService.Delete(r.Context(), chatroomID, uid)
	if failed(w, err,
		missingRoom,
		hiddenRoom,
		failure{repository.ErrInsufficientRole, http.StatusForbidden, "forbidden", "only admins can delete the chatroom"},
	) {
		return
	}

	if h.publisher != nil {
		h.publisher.PublishChatroomDeleted(chatroomID, "deleted by an admin")
	}
	confirmation(w, "chatroom deleted")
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
	if failed(w, err,
		failure{repository.ErrInvalidInviteCode, http.StatusNotFound, "invalid_code", "invalid invite code"},
		roomBan,
	) {
		return
	}

	h.membershipChanged(chatroom.ID)
	JSON(w, http.StatusOK, chatroom)
}

func (h *ChatroomHandler) Leave(w http.ResponseWriter, r *http.Request) {
	uid, chatroomID, ok := chatroomRoute(w, r)
	if !ok {
		return
	}

	err := h.chatroomService.Leave(r.Context(), chatroomID, uid)
	if failed(w, err,
		failure{repository.ErrMemberNotFound, http.StatusNotFound, "not_found", "you are not a member"},
		failure{repository.ErrCannotLeaveMaster, http.StatusBadRequest, "cannot_leave", "Make another member an admin before leaving."},
	) {
		return
	}

	h.membershipChanged(chatroomID)
	confirmation(w, "left chatroom")
}

func (h *ChatroomHandler) GetInvite(w http.ResponseWriter, r *http.Request) {
	uid, id, ok := chatroomRoute(w, r)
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
	uid, chatroomID, ok := chatroomRoute(w, r)
	if !ok {
		return
	}

	code, err := h.chatroomService.RegenerateInviteCode(r.Context(), chatroomID, uid)
	if failed(w, err, hiddenRoom, roomPermission) {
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
	uid, chatroomID, ok := chatroomRoute(w, r)
	if !ok {
		return
	}

	members, err := h.chatroomService.GetMembers(r.Context(), chatroomID, uid)
	if failed(w, err,
		failure{repository.ErrMemberNotFound, http.StatusNotFound, "not_found", "chatroom not found or you are not a member"},
	) {
		return
	}

	JSON(w, http.StatusOK, struct {
		Count   int                      `json:"count"`
		Members []*models.ChatroomMember `json:"members"`
	}{len(members), array(members)})
}

func (h *ChatroomHandler) UpdateMemberRole(w http.ResponseWriter, r *http.Request) {
	uid, chatroomID, targetUID, ok := targetRoute(w, r, chatroomRoute)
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
	h.memberResult(w, chatroomID, err, "cannot demote the last admin", "role updated")
}

func (h *ChatroomHandler) KickMember(w http.ResponseWriter, r *http.Request) {
	uid, room, target, ok := targetRoute(w, r, chatroomRoute)
	if !ok {
		return
	}
	err := h.chatroomService.KickMember(r.Context(), room, target, uid)
	h.memberResult(w, room, err, "cannot remove the last admin", "member kicked")
}

func (h *ChatroomHandler) BanMember(w http.ResponseWriter, r *http.Request) {
	uid, room, target, ok := targetRoute(w, r, chatroomRoute)
	if !ok {
		return
	}
	err := h.chatroomService.BanMember(r.Context(), room, target, uid)
	h.memberResult(w, room, err, "cannot ban the last admin", "member banned")
}

func (h *ChatroomHandler) memberResult(w http.ResponseWriter, room uuid.UUID, err error, denied, success string) {
	if failed(w, err,
		failure{repository.ErrMemberNotFound, http.StatusNotFound, "not_found", "member not found"},
		roomPermission,
		failure{repository.ErrCannotRemoveMaster, http.StatusBadRequest, "invalid_request", denied},
	) {
		return
	}
	h.membershipChanged(room)
	confirmation(w, success)
}

func (h *ChatroomHandler) LeaveWithReconciliation(w http.ResponseWriter, r *http.Request) {
	uid, chatroomID, ok := chatroomRoute(w, r)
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
