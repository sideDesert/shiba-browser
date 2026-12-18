package handler

import (
	"net/http"
	"time"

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
			q := r.URL.Query()
			if q.Get("panel") == "1" {
				var before *time.Time
				var id uuid.UUID
				if q.Has("before") || q.Has("id") {
					stamp, err := time.Parse(time.RFC3339Nano, q.Get("before"))
					cursor, e := uuid.Parse(q.Get("id"))
					if err != nil || e != nil {
						Error(w, 400, "invalid_cursor", "Invalid notification cursor.")
						return
					}
					before, id = &stamp, cursor
				}
				items, err := store.Panel(r.Context(), user, q.Get("origin"), before, id)
				if err != nil {
					Error(w, 500, "notifications_unavailable", "Could not load notifications.")
					return
				}
				JSON(w, 200, items)
				return
			}
			items, err := store.List(r.Context(), user, r.URL.Query().Get("origin"))
			if err != nil {
				Error(w, http.StatusInternalServerError, "notifications_unavailable", "Could not load notifications.")
				return
			}
			JSON(w, http.StatusOK, items)
			return
		}
		var body struct {
			Action string    `json:"action"`
			Scope  string    `json:"scope"`
			Kind   string    `json:"kind"`
			ID     uuid.UUID `json:"id"`
		}
		if !decodeJSON(w, r, &body) {
			return
		}
		if body.ID == uuid.Nil {
			Error(w, 400, "invalid_id", "Choose a notification.")
			return
		}
		switch body.Action {
		case "dismiss":
			if (body.Scope != "item" && body.Scope != "stack" && body.Scope != "all") || (body.Kind != "request" && body.Kind != "direct" && body.Kind != "group") {
				Error(w, 400, "invalid_dismissal", "Choose a notification and scope.")
				return
			}
			batch, err := store.Dismiss(r.Context(), user, body.Kind, body.ID, body.Scope)
			if err != nil {
				Error(w, 500, "dismiss_failed", "Could not dismiss notifications.")
				return
			}
			JSON(w, 200, map[string]uuid.UUID{"batch": batch})
			return
		case "undo":
			if err := store.Undo(r.Context(), user, body.ID); err != nil {
				Error(w, 500, "undo_failed", "Could not restore notifications.")
				return
			}
			w.WriteHeader(http.StatusNoContent)
			return
		case "":
		default:
			Error(w, 400, "invalid_action", "Unknown notification action.")
			return
		}
		if body.Kind != "direct" && body.Kind != "group" {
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
