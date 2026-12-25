package handler

import (
	"context"
	"net/http"

	"github.com/google/uuid"
	"golang.org/x/sync/errgroup"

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
	if !decodeJSON(w, r, &input) {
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

	var received, sent []*models.FriendRequest
	group, ctx := errgroup.WithContext(r.Context())
	group.Go(func() error {
		var err error
		received, err = h.friendshipService.GetPendingRequests(ctx, id)
		return err
	})
	group.Go(func() error {
		var err error
		sent, err = h.friendshipService.GetSentRequests(ctx, id)
		return err
	})
	if err := group.Wait(); err != nil {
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
	h.changeRequest(w, r, h.friendshipService.AcceptRequest, "accepted")
}

func (h *FriendshipHandler) RejectRequest(w http.ResponseWriter, r *http.Request) {
	h.changeRequest(w, r, h.friendshipService.RejectRequest, "rejected")
}

func (h *FriendshipHandler) WithdrawRequest(w http.ResponseWriter, r *http.Request) {
	h.changeRequest(w, r, h.friendshipService.WithdrawRequest, "withdrawn")
}

func (h *FriendshipHandler) changeRequest(w http.ResponseWriter, r *http.Request, apply func(context.Context, uuid.UUID, uuid.UUID) error, state string) {
	uid, ok := authenticatedUser(w, r)
	if !ok {
		return
	}

	requestID, ok := routeID(w, r, "id", "invalid_request_id", "invalid request ID format")
	if !ok {
		return
	}

	err := apply(r.Context(), requestID, uid)
	if err != nil {
		if err == repository.ErrFriendRequestNotFound {
			Error(w, http.StatusNotFound, "not_found", "friend request not found")
			return
		}
		Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		return
	}

	JSON(w, http.StatusOK, map[string]string{"message": "friend request " + state})
}

func (h *FriendshipHandler) RemoveFriend(w http.ResponseWriter, r *http.Request) {
	uid, ok := authenticatedUser(w, r)
	if !ok {
		return
	}

	friendID, ok := routeID(w, r, "id", "invalid_friend_id", "invalid friend ID format")
	if !ok {
		return
	}

	err := h.friendshipService.RemoveFriend(r.Context(), uid, friendID)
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
