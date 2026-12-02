package handler

import (
	"encoding/json"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"shiba/internal/middleware"
	"shiba/internal/models"
	"shiba/internal/repository"
	"shiba/internal/service"
)

type FriendshipHandler struct {
	friendshipService *service.FriendshipService
}

func NewFriendshipHandler(friendshipService *service.FriendshipService) *FriendshipHandler {
	return &FriendshipHandler{friendshipService: friendshipService}
}

func (h *FriendshipHandler) ListFriends(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		Error(w, http.StatusUnauthorized, "unauthorized", "user not authenticated")
		return
	}

	id, err := uuid.Parse(userID)
	if err != nil {
		Error(w, http.StatusBadRequest, "invalid_id", "invalid user ID")
		return
	}

	friends, err := h.friendshipService.GetFriends(r.Context(), id)
	if err != nil {
		Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		return
	}

	if friends == nil {
		friends = []*models.Friendship{}
	}

	JSON(w, http.StatusOK, map[string]interface{}{
		"friends": friends,
		"count":   len(friends),
	})
}

func (h *FriendshipHandler) SendRequest(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		Error(w, http.StatusUnauthorized, "unauthorized", "user not authenticated")
		return
	}

	fromID, err := uuid.Parse(userID)
	if err != nil {
		Error(w, http.StatusBadRequest, "invalid_id", "invalid user ID")
		return
	}

	var input models.SendFriendRequestInput
	if err := json.NewDecoder(r.Body).Decode(&input); err != nil {
		Error(w, http.StatusBadRequest, "invalid_request", "invalid JSON body")
		return
	}

	if input.ToUserID == uuid.Nil {
		Error(w, http.StatusBadRequest, "missing_to_user_id", "to_user_id is required")
		return
	}

	request, err := h.friendshipService.SendFriendRequest(r.Context(), fromID, input.ToUserID)
	if err != nil {
		switch err {
		case repository.ErrCannotFriendSelf:
			Error(w, http.StatusBadRequest, "invalid_request", "cannot send friend request to yourself")
		case repository.ErrAlreadyFriends:
			Error(w, http.StatusConflict, "already_friends", "you are already friends with this user")
		case repository.ErrRequestAlreadyExists:
			Error(w, http.StatusConflict, "request_exists", "a pending friend request already exists")
		case repository.ErrUserNotFound:
			Error(w, http.StatusNotFound, "user_not_found", "user not found")
		default:
			Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		}
		return
	}

	JSON(w, http.StatusCreated, request)
}

func (h *FriendshipHandler) ListPendingRequests(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		Error(w, http.StatusUnauthorized, "unauthorized", "user not authenticated")
		return
	}

	id, err := uuid.Parse(userID)
	if err != nil {
		Error(w, http.StatusBadRequest, "invalid_id", "invalid user ID")
		return
	}

	// Get both received and sent requests
	received, err := h.friendshipService.GetPendingRequests(r.Context(), id)
	if err != nil {
		Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		return
	}

	sent, err := h.friendshipService.GetSentRequests(r.Context(), id)
	if err != nil {
		Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		return
	}

	if received == nil {
		received = []*models.FriendRequest{}
	}
	if sent == nil {
		sent = []*models.FriendRequest{}
	}

	JSON(w, http.StatusOK, map[string]interface{}{
		"received": received,
		"sent":     sent,
	})
}

func (h *FriendshipHandler) AcceptRequest(w http.ResponseWriter, r *http.Request) {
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

	requestID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		Error(w, http.StatusBadRequest, "invalid_request_id", "invalid request ID format")
		return
	}

	err = h.friendshipService.AcceptRequest(r.Context(), requestID, uid)
	if err != nil {
		if err == repository.ErrFriendRequestNotFound {
			Error(w, http.StatusNotFound, "not_found", "friend request not found")
			return
		}
		Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		return
	}

	JSON(w, http.StatusOK, map[string]string{"message": "friend request accepted"})
}

func (h *FriendshipHandler) RejectRequest(w http.ResponseWriter, r *http.Request) {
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

	requestID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		Error(w, http.StatusBadRequest, "invalid_request_id", "invalid request ID format")
		return
	}

	err = h.friendshipService.RejectRequest(r.Context(), requestID, uid)
	if err != nil {
		if err == repository.ErrFriendRequestNotFound {
			Error(w, http.StatusNotFound, "not_found", "friend request not found")
			return
		}
		Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		return
	}

	JSON(w, http.StatusOK, map[string]string{"message": "friend request rejected"})
}

func (h *FriendshipHandler) RemoveFriend(w http.ResponseWriter, r *http.Request) {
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

	friendID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		Error(w, http.StatusBadRequest, "invalid_friend_id", "invalid friend ID format")
		return
	}

	err = h.friendshipService.RemoveFriend(r.Context(), uid, friendID)
	if err != nil {
		if err == repository.ErrFriendshipNotFound {
			Error(w, http.StatusNotFound, "not_found", "friendship not found")
			return
		}
		Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		return
	}

	JSON(w, http.StatusOK, map[string]string{"message": "friend removed"})
}
