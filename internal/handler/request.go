package handler

import (
	"encoding/json"
	"net/http"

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

func decodeJSON(w http.ResponseWriter, r *http.Request, input any) bool {
	if err := json.NewDecoder(r.Body).Decode(input); err != nil {
		Error(w, http.StatusBadRequest, "invalid_request", "invalid JSON body")
		return false
	}
	return true
}
