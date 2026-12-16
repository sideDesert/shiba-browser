package handler

import (
	"net/http"

	"github.com/google/uuid"

	"shiba/internal/repository"
)

func Notifications(store repository.Notifications) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "private, no-store")
		user, ok := authenticatedUser(w, r)
		if !ok {
			return
		}
		if r.Method == http.MethodGet {
			items, err := store.List(r.Context(), user, r.URL.Query().Get("origin"))
			if err != nil {
				Error(w, http.StatusInternalServerError, "notifications_unavailable", "Could not load notifications.")
				return
			}
			JSON(w, http.StatusOK, items)
			return
		}
		var body struct {
			Kind string    `json:"kind"`
			ID   uuid.UUID `json:"id"`
		}
		if !decodeJSON(w, r, &body) {
			return
		}
		if body.ID == uuid.Nil || (body.Kind != "direct" && body.Kind != "group") {
			Error(w, http.StatusBadRequest, "invalid_read", "Choose a message.")
			return
		}
		if err := store.Read(r.Context(), user, body.Kind, body.ID); err != nil {
			Error(w, http.StatusInternalServerError, "read_failed", "Could not mark conversation read.")
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}
}
