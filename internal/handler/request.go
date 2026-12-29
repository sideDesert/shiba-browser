package handler

import (
	"encoding/json"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"shiba/internal/middleware"
)

func authenticatedUser(w http.ResponseWriter, r *http.Request) (uuid.UUID, bool) {
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		Error(w, http.StatusUnauthorized, "unauthorized", "user not authenticated")
		return uuid.Nil, false
	}
	id, err := uuid.Parse(userID)
	if err != nil {
		Error(w, http.StatusBadRequest, "invalid_id", "invalid user ID")
		return uuid.Nil, false
	}
	return id, true
}

func routeID(w http.ResponseWriter, r *http.Request, parameter, code, message string) (uuid.UUID, bool) {
	id, err := uuid.Parse(chi.URLParam(r, parameter))
	if err != nil {
		Error(w, http.StatusBadRequest, code, message)
		return uuid.Nil, false
	}
	return id, true
}

func authenticatedRoute(w http.ResponseWriter, r *http.Request, code, message string) (uuid.UUID, uuid.UUID, bool) {
	uid, ok := authenticatedUser(w, r)
	if !ok {
		return uuid.Nil, uuid.Nil, false
	}
	id, ok := routeID(w, r, "id", code, message)
	return uid, id, ok
}

func chatroomRoute(w http.ResponseWriter, r *http.Request) (uuid.UUID, uuid.UUID, bool) {
	return authenticatedRoute(w, r, "invalid_chatroom_id", "invalid chatroom ID format")
}

func callRoute(w http.ResponseWriter, r *http.Request) (uuid.UUID, uuid.UUID, bool) {
	return authenticatedRoute(w, r, "invalid_call_id", "invalid call ID format")
}

func messageRoute(w http.ResponseWriter, r *http.Request) (uuid.UUID, uuid.UUID, bool) {
	return authenticatedRoute(w, r, "invalid_message_id", "invalid message ID format")
}

func decodeJSON(w http.ResponseWriter, r *http.Request, input any) bool {
	if err := json.NewDecoder(r.Body).Decode(input); err != nil {
		Error(w, http.StatusBadRequest, "invalid_request", "invalid JSON body")
		return false
	}
	return true
}

type resourceRoute func(http.ResponseWriter, *http.Request) (uuid.UUID, uuid.UUID, bool)

func targetRoute(w http.ResponseWriter, r *http.Request, route resourceRoute) (uuid.UUID, uuid.UUID, uuid.UUID, bool) {
	uid, id, ok := route(w, r)
	if !ok {
		return uuid.Nil, uuid.Nil, uuid.Nil, false
	}
	target, ok := routeID(w, r, "uid", "invalid_user_id", "invalid user ID format")
	return uid, id, target, ok
}
