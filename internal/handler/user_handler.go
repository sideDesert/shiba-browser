package handler

import (
	"encoding/json"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"shiba/internal/middleware"
	"shiba/internal/models"
	"shiba/internal/repository"
	"shiba/internal/service"
)

type UserHandler struct {
	userService *service.UserService
}

func NewUserHandler(userService *service.UserService) *UserHandler {
	return &UserHandler{userService: userService}
}

func (h *UserHandler) GetMe(w http.ResponseWriter, r *http.Request) {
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

	user, err := h.userService.GetByID(r.Context(), id)
	if err != nil {
		if err == repository.ErrUserNotFound {
			Error(w, http.StatusNotFound, "not_found", "user not found")
			return
		}
		Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		return
	}

	JSON(w, http.StatusOK, user)
}

func (h *UserHandler) UpdateMe(w http.ResponseWriter, r *http.Request) {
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

	var update models.UserUpdate
	if err := json.NewDecoder(r.Body).Decode(&update); err != nil {
		Error(w, http.StatusBadRequest, "invalid_request", "invalid JSON body")
		return
	}

	// Validate display name length
	if update.DisplayName != nil && (len(*update.DisplayName) < 1 || len(*update.DisplayName) > 100) {
		Error(w, http.StatusBadRequest, "invalid_display_name", "display name must be 1-100 characters")
		return
	}

	user, err := h.userService.Update(r.Context(), id, &update)
	if err != nil {
		if err == repository.ErrUserNotFound {
			Error(w, http.StatusNotFound, "not_found", "user not found")
			return
		}
		Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		return
	}

	JSON(w, http.StatusOK, user)
}

func (h *UserHandler) GetByID(w http.ResponseWriter, r *http.Request) {
	idParam := chi.URLParam(r, "id")
	id, err := uuid.Parse(idParam)
	if err != nil {
		Error(w, http.StatusBadRequest, "invalid_id", "invalid user ID format")
		return
	}

	user, err := h.userService.GetByID(r.Context(), id)
	if err != nil {
		if err == repository.ErrUserNotFound {
			Error(w, http.StatusNotFound, "not_found", "user not found")
			return
		}
		Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		return
	}

	JSON(w, http.StatusOK, user)
}

func (h *UserHandler) Search(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query().Get("q")
	if query == "" {
		Error(w, http.StatusBadRequest, "missing_query", "search query 'q' is required")
		return
	}

	if len(query) < 2 {
		Error(w, http.StatusBadRequest, "query_too_short", "search query must be at least 2 characters")
		return
	}

	limit := 20
	if limitStr := r.URL.Query().Get("limit"); limitStr != "" {
		if l, err := strconv.Atoi(limitStr); err == nil && l > 0 && l <= 50 {
			limit = l
		}
	}

	users, err := h.userService.Search(r.Context(), query, limit)
	if err != nil {
		Error(w, http.StatusInternalServerError, "internal_error", err.Error())
		return
	}

	JSON(w, http.StatusOK, map[string]interface{}{
		"users": users,
		"count": len(users),
	})
}
