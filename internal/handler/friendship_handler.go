package handler

import (
	"context"
	"net/http"

	"github.com/google/uuid"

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
	id, ok := authenticatedUser(w, r)
	if !ok {
		return
	}

	friends, err := h.friendshipService.GetFriends(r.Context(), id)
	if failed(w, err) {
		return
	}

	JSON(w, http.StatusOK, struct {
		Count   int                  `json:"count"`
		Friends []*models.Friendship `json:"friends"`
	}{len(friends), array(friends)})
}

func (h *FriendshipHandler) SendRequest(w http.ResponseWriter, r *http.Request) {
	fromID, ok := authenticatedUser(w, r)
	if !ok {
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
	if failed(w, err,
		failure{repository.ErrCannotFriendSelf, http.StatusBadRequest, "invalid_request", "cannot send friend request to yourself"},
		failure{repository.ErrAlreadyFriends, http.StatusConflict, "already_friends", "you are already friends with this user"},
		failure{repository.ErrRequestAlreadyExists, http.StatusConflict, "request_exists", "a pending friend request already exists"},
		failure{repository.ErrUserNotFound, http.StatusNotFound, "user_not_found", "user not found"},
	) {
		return
	}

	JSON(w, http.StatusCreated, request)
}

func (h *FriendshipHandler) ListPendingRequests(w http.ResponseWriter, r *http.Request) {
	id, ok := authenticatedUser(w, r)
	if !ok {
		return
	}

	received, sent, err := h.friendshipService.GetPendingRequests(r.Context(), id)
	if failed(w, err) {
		return
	}

	JSON(w, http.StatusOK, struct {
		Received []*models.FriendRequest `json:"received"`
		Sent     []*models.FriendRequest `json:"sent"`
	}{array(received), array(sent)})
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
	uid, requestID, ok := authenticatedRoute(w, r, "invalid_request_id", "invalid request ID format")
	if !ok {
		return
	}

	err := apply(r.Context(), requestID, uid)
	if failed(w, err, failure{repository.ErrFriendRequestNotFound, http.StatusNotFound, "not_found", "friend request not found"}) {
		return
	}

	confirmation(w, "friend request "+state)
}

func (h *FriendshipHandler) RemoveFriend(w http.ResponseWriter, r *http.Request) {
	uid, friendID, ok := authenticatedRoute(w, r, "invalid_friend_id", "invalid friend ID format")
	if !ok {
		return
	}

	err := h.friendshipService.RemoveFriend(r.Context(), uid, friendID)
	if failed(w, err, failure{repository.ErrFriendshipNotFound, http.StatusNotFound, "not_found", "friendship not found"}) {
		return
	}

	confirmation(w, "friend removed")
}
