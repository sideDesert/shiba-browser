package handler_test

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"shiba/internal/handler"
	"shiba/internal/models"
	"shiba/internal/repository"
	"shiba/internal/service"
	"shiba/internal/testutil"
)

func setupUserHandler(t *testing.T) (*handler.UserHandler, *repository.UserRepository, func()) {
	t.Helper()

	pool := testutil.GetTestDB(t)
	testutil.CleanupDB(t, pool)

	userRepo := repository.NewUserRepository(pool)
	userService := service.NewUserService(userRepo)
	userHandler := handler.NewUserHandler(userService)

	cleanup := func() {
		testutil.CleanupDB(t, pool)
		pool.Close()
	}

	return userHandler, userRepo, cleanup
}

func TestUserHandler_GetMe(t *testing.T) {
	h, _, cleanup := setupUserHandler(t)
	defer cleanup()

	pool := testutil.GetTestDB(t)
	user := testutil.CreateTestUser(t, pool, "Alice")

	t.Run("returns current user", func(t *testing.T) {
		r := httptest.NewRequest("GET", "/api/users/me", nil)
		r = withUserContext(r, user.ID.String())
		w := httptest.NewRecorder()

		h.GetMe(w, r)

		if w.Code != http.StatusOK {
			t.Errorf("expected status 200, got %d: %s", w.Code, w.Body.String())
		}

		var resp models.User
		json.NewDecoder(w.Body).Decode(&resp)

		if resp.ID != user.ID {
			t.Errorf("expected ID %s, got %s", user.ID, resp.ID)
		}
		if resp.DisplayName != user.DisplayName {
			t.Errorf("expected display name %s, got %s", user.DisplayName, resp.DisplayName)
		}
	})

	t.Run("returns 401 when not authenticated", func(t *testing.T) {
		r := httptest.NewRequest("GET", "/api/users/me", nil)
		// No user context
		w := httptest.NewRecorder()

		h.GetMe(w, r)

		if w.Code != http.StatusUnauthorized {
			t.Errorf("expected status 401, got %d", w.Code)
		}
	})

	t.Run("returns 404 when user not found", func(t *testing.T) {
		nonExistentID := uuid.New()
		r := httptest.NewRequest("GET", "/api/users/me", nil)
		r = withUserContext(r, nonExistentID.String())
		w := httptest.NewRecorder()

		h.GetMe(w, r)

		if w.Code != http.StatusNotFound {
			t.Errorf("expected status 404, got %d", w.Code)
		}
	})

	t.Run("returns 400 for invalid user ID format", func(t *testing.T) {
		r := httptest.NewRequest("GET", "/api/users/me", nil)
		r = withUserContext(r, "not-a-valid-uuid")
		w := httptest.NewRecorder()

		h.GetMe(w, r)

		if w.Code != http.StatusBadRequest {
			t.Errorf("expected status 400, got %d", w.Code)
		}
	})
}

func TestUserHandler_UpdateMe(t *testing.T) {
	h, _, cleanup := setupUserHandler(t)
	defer cleanup()

	pool := testutil.GetTestDB(t)
	user := testutil.CreateTestUser(t, pool, "Alice")

	t.Run("updates display name", func(t *testing.T) {
		body := map[string]string{"display_name": "Alice Updated"}
		bodyBytes, _ := json.Marshal(body)

		r := httptest.NewRequest("PATCH", "/api/users/me", bytes.NewReader(bodyBytes))
		r = withUserContext(r, user.ID.String())
		r.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()

		h.UpdateMe(w, r)

		if w.Code != http.StatusOK {
			t.Errorf("expected status 200, got %d: %s", w.Code, w.Body.String())
		}

		var resp models.User
		json.NewDecoder(w.Body).Decode(&resp)

		if resp.DisplayName != "Alice Updated" {
			t.Errorf("expected display name 'Alice Updated', got %s", resp.DisplayName)
		}
	})

	t.Run("updates avatar URL", func(t *testing.T) {
		body := map[string]string{"avatar_url": "https://example.com/avatar.jpg"}
		bodyBytes, _ := json.Marshal(body)

		r := httptest.NewRequest("PATCH", "/api/users/me", bytes.NewReader(bodyBytes))
		r = withUserContext(r, user.ID.String())
		r.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()

		h.UpdateMe(w, r)

		if w.Code != http.StatusOK {
			t.Errorf("expected status 200, got %d: %s", w.Code, w.Body.String())
		}

		var resp models.User
		json.NewDecoder(w.Body).Decode(&resp)

		if resp.AvatarURL == nil || *resp.AvatarURL != "https://example.com/avatar.jpg" {
			t.Errorf("expected avatar URL 'https://example.com/avatar.jpg', got %v", resp.AvatarURL)
		}
	})

	t.Run("returns 400 for empty display name", func(t *testing.T) {
		body := map[string]string{"display_name": ""}
		bodyBytes, _ := json.Marshal(body)

		r := httptest.NewRequest("PATCH", "/api/users/me", bytes.NewReader(bodyBytes))
		r = withUserContext(r, user.ID.String())
		r.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()

		h.UpdateMe(w, r)

		if w.Code != http.StatusBadRequest {
			t.Errorf("expected status 400, got %d", w.Code)
		}
	})

	t.Run("returns 400 for too long display name", func(t *testing.T) {
		// Create a string longer than 100 characters
		longName := ""
		for i := 0; i < 101; i++ {
			longName += "a"
		}
		body := map[string]string{"display_name": longName}
		bodyBytes, _ := json.Marshal(body)

		r := httptest.NewRequest("PATCH", "/api/users/me", bytes.NewReader(bodyBytes))
		r = withUserContext(r, user.ID.String())
		r.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()

		h.UpdateMe(w, r)

		if w.Code != http.StatusBadRequest {
			t.Errorf("expected status 400, got %d", w.Code)
		}
	})

	t.Run("returns 400 for invalid JSON", func(t *testing.T) {
		r := httptest.NewRequest("PATCH", "/api/users/me", bytes.NewReader([]byte("not json")))
		r = withUserContext(r, user.ID.String())
		r.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()

		h.UpdateMe(w, r)

		if w.Code != http.StatusBadRequest {
			t.Errorf("expected status 400, got %d", w.Code)
		}
	})

	t.Run("returns 401 when not authenticated", func(t *testing.T) {
		body := map[string]string{"display_name": "Test"}
		bodyBytes, _ := json.Marshal(body)

		r := httptest.NewRequest("PATCH", "/api/users/me", bytes.NewReader(bodyBytes))
		r.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()

		h.UpdateMe(w, r)

		if w.Code != http.StatusUnauthorized {
			t.Errorf("expected status 401, got %d", w.Code)
		}
	})
}

func TestUserHandler_GetByID(t *testing.T) {
	h, _, cleanup := setupUserHandler(t)
	defer cleanup()

	pool := testutil.GetTestDB(t)
	user := testutil.CreateTestUser(t, pool, "Alice")

	t.Run("returns user by ID", func(t *testing.T) {
		r := httptest.NewRequest("GET", "/api/users/"+user.ID.String(), nil)

		rctx := chi.NewRouteContext()
		rctx.URLParams.Add("id", user.ID.String())
		r = r.WithContext(context.WithValue(r.Context(), chi.RouteCtxKey, rctx))

		w := httptest.NewRecorder()

		h.GetByID(w, r)

		if w.Code != http.StatusOK {
			t.Errorf("expected status 200, got %d: %s", w.Code, w.Body.String())
		}

		var resp models.User
		json.NewDecoder(w.Body).Decode(&resp)

		if resp.ID != user.ID {
			t.Errorf("expected ID %s, got %s", user.ID, resp.ID)
		}
	})

	t.Run("returns 404 for non-existent user", func(t *testing.T) {
		nonExistentID := uuid.New()
		r := httptest.NewRequest("GET", "/api/users/"+nonExistentID.String(), nil)

		rctx := chi.NewRouteContext()
		rctx.URLParams.Add("id", nonExistentID.String())
		r = r.WithContext(context.WithValue(r.Context(), chi.RouteCtxKey, rctx))

		w := httptest.NewRecorder()

		h.GetByID(w, r)

		if w.Code != http.StatusNotFound {
			t.Errorf("expected status 404, got %d", w.Code)
		}
	})

	t.Run("returns 400 for invalid ID format", func(t *testing.T) {
		r := httptest.NewRequest("GET", "/api/users/not-a-uuid", nil)

		rctx := chi.NewRouteContext()
		rctx.URLParams.Add("id", "not-a-uuid")
		r = r.WithContext(context.WithValue(r.Context(), chi.RouteCtxKey, rctx))

		w := httptest.NewRecorder()

		h.GetByID(w, r)

		if w.Code != http.StatusBadRequest {
			t.Errorf("expected status 400, got %d", w.Code)
		}
	})
}

func TestUserHandler_Search(t *testing.T) {
	h, _, cleanup := setupUserHandler(t)
	defer cleanup()

	pool := testutil.GetTestDB(t)
	testutil.CreateTestUser(t, pool, "Alice")
	testutil.CreateTestUser(t, pool, "Alicia")
	testutil.CreateTestUser(t, pool, "Bob")

	t.Run("searches users by query", func(t *testing.T) {
		r := httptest.NewRequest("GET", "/api/users/search?q=Ali", nil)
		w := httptest.NewRecorder()

		h.Search(w, r)

		if w.Code != http.StatusOK {
			t.Errorf("expected status 200, got %d: %s", w.Code, w.Body.String())
		}

		var resp map[string]interface{}
		json.NewDecoder(w.Body).Decode(&resp)

		count := int(resp["count"].(float64))
		if count != 2 {
			t.Errorf("expected 2 results, got %d", count)
		}
	})

	t.Run("respects limit parameter", func(t *testing.T) {
		r := httptest.NewRequest("GET", "/api/users/search?q=test.com&limit=1", nil)
		w := httptest.NewRecorder()

		h.Search(w, r)

		if w.Code != http.StatusOK {
			t.Errorf("expected status 200, got %d", w.Code)
		}

		var resp map[string]interface{}
		json.NewDecoder(w.Body).Decode(&resp)

		count := int(resp["count"].(float64))
		if count != 1 {
			t.Errorf("expected 1 result, got %d", count)
		}
	})

	t.Run("returns 400 for missing query", func(t *testing.T) {
		r := httptest.NewRequest("GET", "/api/users/search", nil)
		w := httptest.NewRecorder()

		h.Search(w, r)

		if w.Code != http.StatusBadRequest {
			t.Errorf("expected status 400, got %d", w.Code)
		}
	})

	t.Run("returns 400 for empty query", func(t *testing.T) {
		r := httptest.NewRequest("GET", "/api/users/search?q=", nil)
		w := httptest.NewRecorder()

		h.Search(w, r)

		if w.Code != http.StatusBadRequest {
			t.Errorf("expected status 400, got %d", w.Code)
		}
	})

	t.Run("returns 400 for query too short", func(t *testing.T) {
		r := httptest.NewRequest("GET", "/api/users/search?q=a", nil)
		w := httptest.NewRecorder()

		h.Search(w, r)

		if w.Code != http.StatusBadRequest {
			t.Errorf("expected status 400, got %d", w.Code)
		}
	})

	t.Run("returns empty list for no matches", func(t *testing.T) {
		r := httptest.NewRequest("GET", "/api/users/search?q=zzz-no-match", nil)
		w := httptest.NewRecorder()

		h.Search(w, r)

		if w.Code != http.StatusOK {
			t.Errorf("expected status 200, got %d", w.Code)
		}

		var resp map[string]interface{}
		json.NewDecoder(w.Body).Decode(&resp)

		count := int(resp["count"].(float64))
		if count != 0 {
			t.Errorf("expected 0 results, got %d", count)
		}
	})
}
