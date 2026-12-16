package handler

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"shiba/internal/middleware"
	"shiba/internal/repository"
)

func DirectMessages(messages *repository.DirectMessageRepository) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		identity, ok := middleware.GetUserID(r.Context())
		user, userErr := uuid.Parse(identity)
		if !ok || userErr != nil {
			Error(w, http.StatusUnauthorized, "unauthorized", "Sign in to use Chat.")
			return
		}
		peer, err := uuid.Parse(chi.URLParam(r, "id"))
		if err != nil || peer == user || peer == uuid.Nil {
			Error(w, http.StatusBadRequest, "invalid_recipient", "Select a friend.")
			return
		}
		w.Header().Set("Cache-Control", "private, no-store")
		if r.Method == http.MethodGet {
			history, err := messages.History(r.Context(), user, peer)
			if err != nil {
				Error(w, http.StatusInternalServerError, "history_unavailable", "Couldn’t load messages.")
				return
			}
			JSON(w, http.StatusOK, history)
			return
		}

		var body struct {
			ReplyToID *uuid.UUID `json:"replyToId"`
			Content   string     `json:"content"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 25_000)).Decode(&body); err != nil {
			Error(w, http.StatusBadRequest, "invalid_message", "Enter a valid message.")
			return
		}
		content := strings.TrimSpace(body.Content)
		if content == "" || len(content) > 4000 || strings.ContainsRune(content, '\x00') {
			Error(w, http.StatusBadRequest, "invalid_message", "Enter a message up to 4,000 bytes.")
			return
		}
		message, err := messages.SendReply(r.Context(), user, peer, content, body.ReplyToID)
		if errors.Is(err, pgx.ErrNoRows) {
			if body.ReplyToID != nil {
				Error(w, http.StatusBadRequest, "invalid_reply", "Cannot reply to this message.")
				return
			}
			Error(w, http.StatusForbidden, "not_friends", "You can only message accepted friends.")
			return
		}
		if err != nil {
			Error(w, http.StatusInternalServerError, "send_unavailable", "Couldn’t send the message.")
			return
		}
		JSON(w, http.StatusCreated, message)
	}
}
