package handler

import (
	"errors"
	"net/http"

	"github.com/google/uuid"

	"shiba/internal/repository"
)

func DirectSessions(rooms *repository.ChatroomRepository) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "private, no-store")
		user, ok := authenticatedUser(w, r)
		if !ok {
			return
		}
		ctx := r.Context()
		var err error
		var expected uuid.UUID
		if r.Method == http.MethodPost {
			var body struct {
				Action string    `json:"action"`
				ID     uuid.UUID `json:"id"`
				CallID uuid.UUID `json:"callId"`
				Guest  uuid.UUID `json:"guest"`
			}
			if !decodeJSON(w, r, &body) {
				return
			}
			switch body.Action {
			case "call", "screening":
				expected, err = rooms.InviteDirect(ctx, user, body.ID, body.Action)
			case "invite":
				expected = body.ID
				err = rooms.InviteGuest(ctx, user, body.ID, body.CallID, body.Guest)
			case "accept":
				expected = body.ID
				err = rooms.AcceptDirect(ctx, user, body.ID)
			case "end":
				err = rooms.EndDirect(ctx, user, body.ID)
			default:
				Error(w, 400, "invalid_action", "Invalid call action.")
				return
			}
		}
		var session *repository.DirectSession
		if err == nil {
			watching, _ := uuid.Parse(r.URL.Query().Get("watching"))
			session, err = rooms.DirectSession(ctx, user, watching)
			if err == nil && expected != uuid.Nil && (session == nil || session.ID != expected) {
				err = repository.ErrDirectUnavailable
			}
		}
		switch {
		case errors.Is(err, repository.ErrDirectBusy):
			Error(w, 409, "busy", "One of you is already in a direct call.")
		case errors.Is(err, repository.ErrDirectUnavailable):
			Error(w, 409, "unavailable", "This invitation is no longer available.")
		case err != nil:
			Error(w, 500, "direct_error", "Could not update the call.")
		default:
			JSON(w, 200, session)
		}
	}
}

// Temporary rooms expose media APIs only. Their conversation stays in direct messages.
func GroupOnly(rooms *repository.ChatroomRepository) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			id, ok := routeID(w, r, "id", "invalid_chatroom_id", "Invalid room.")
			if !ok {
				return
			}
			direct, err := rooms.IsDirect(r.Context(), id)
			if err != nil {
				Error(w, 500, "room_error", "Could not check room.")
				return
			}
			if direct {
				Error(w, 404, "not_found", "Room not found.")
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}
