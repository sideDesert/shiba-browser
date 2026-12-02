package handler_test

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"

	"shiba/internal/handler"
	"shiba/internal/middleware"
	"shiba/internal/models"
	"shiba/internal/repository"
	"shiba/internal/service"
	"shiba/internal/testutil"
)

func setupFriendshipHandler(t *testing.T) (*handler.FriendshipHandler, *repository.FriendshipRepository, func()) {
	t.Helper()

	pool := testutil.GetTestDB(t)
	testutil.CleanupDB(t, pool)

	userRepo := repository.NewUserRepository(pool)
	friendshipRepo := repository.NewFriendshipRepository(pool)
	friendshipService := service.NewFriendshipService(friendshipRepo, userRepo)
	friendshipHandler := handler.NewFriendshipHandler(friendshipService)

	cleanup := func() {
		testutil.CleanupDB(t, pool)
		pool.Close()
	}

	return friendshipHandler, friendshipRepo, cleanup
}

func withUserContext(r *http.Request, userID string) *http.Request {
	ctx := context.WithValue(r.Context(), middleware.UserIDKey, userID)
	return r.WithContext(ctx)
}

func TestFriendshipHandler_ListFriends(t *testing.T) {
	h, repo, cleanup := setupFriendshipHandler(t)
	defer cleanup()

	pool := testutil.GetTestDB(t)
	user1 := testutil.CreateTestUser(t, pool, "Alice")
	user2 := testutil.CreateTestUser(t, pool, "Bob")

	// Create friendship
	req, _ := repo.CreateFriendRequest(context.Background(), user1.ID, user2.ID)
	repo.AcceptFriendRequest(context.Background(), req.ID, user2.ID)

	t.Run("returns friends list", func(t *testing.T) {
		r := httptest.NewRequest("GET", "/api/friends", nil)
		r = withUserContext(r, user1.ID.String())
		w := httptest.NewRecorder()

		h.ListFriends(w, r)

		if w.Code != http.StatusOK {
			t.Errorf("expected status 200, got %d", w.Code)
		}

		var resp map[string]interface{}
		json.NewDecoder(w.Body).Decode(&resp)

		count := int(resp["count"].(float64))
		if count != 1 {
			t.Errorf("expected 1 friend, got %d", count)
		}
	})

	t.Run("returns empty list for user with no friends", func(t *testing.T) {
		user3 := testutil.CreateTestUser(t, pool, "Charlie")

		r := httptest.NewRequest("GET", "/api/friends", nil)
		r = withUserContext(r, user3.ID.String())
		w := httptest.NewRecorder()

		h.ListFriends(w, r)

		if w.Code != http.StatusOK {
			t.Errorf("expected status 200, got %d", w.Code)
		}

		var resp map[string]interface{}
		json.NewDecoder(w.Body).Decode(&resp)

		count := int(resp["count"].(float64))
		if count != 0 {
			t.Errorf("expected 0 friends, got %d", count)
		}
	})
}

func TestFriendshipHandler_SendRequest(t *testing.T) {
	h, _, cleanup := setupFriendshipHandler(t)
	defer cleanup()

	pool := testutil.GetTestDB(t)
	user1 := testutil.CreateTestUser(t, pool, "Alice")
	user2 := testutil.CreateTestUser(t, pool, "Bob")

	t.Run("sends friend request successfully", func(t *testing.T) {
		body := map[string]string{"to_user_id": user2.ID.String()}
		bodyBytes, _ := json.Marshal(body)

		r := httptest.NewRequest("POST", "/api/friends/request", bytes.NewReader(bodyBytes))
		r = withUserContext(r, user1.ID.String())
		r.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()

		h.SendRequest(w, r)

		if w.Code != http.StatusCreated {
			t.Errorf("expected status 201, got %d: %s", w.Code, w.Body.String())
		}

		var resp models.FriendRequest
		json.NewDecoder(w.Body).Decode(&resp)

		if resp.FromUserID != user1.ID {
			t.Errorf("expected from_user_id %s, got %s", user1.ID, resp.FromUserID)
		}
		if resp.ToUserID != user2.ID {
			t.Errorf("expected to_user_id %s, got %s", user2.ID, resp.ToUserID)
		}
	})

	t.Run("returns error for self-request", func(t *testing.T) {
		body := map[string]string{"to_user_id": user1.ID.String()}
		bodyBytes, _ := json.Marshal(body)

		r := httptest.NewRequest("POST", "/api/friends/request", bytes.NewReader(bodyBytes))
		r = withUserContext(r, user1.ID.String())
		r.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()

		h.SendRequest(w, r)

		if w.Code != http.StatusBadRequest {
			t.Errorf("expected status 400, got %d", w.Code)
		}
	})
}

func TestFriendshipHandler_AcceptRequest(t *testing.T) {
	h, repo, cleanup := setupFriendshipHandler(t)
	defer cleanup()

	pool := testutil.GetTestDB(t)
	user1 := testutil.CreateTestUser(t, pool, "Alice")
	user2 := testutil.CreateTestUser(t, pool, "Bob")

	t.Run("accepts friend request", func(t *testing.T) {
		req, _ := repo.CreateFriendRequest(context.Background(), user1.ID, user2.ID)

		r := httptest.NewRequest("POST", "/api/friends/requests/"+req.ID.String()+"/accept", nil)
		r = withUserContext(r, user2.ID.String())

		// Set up chi URL params
		rctx := chi.NewRouteContext()
		rctx.URLParams.Add("id", req.ID.String())
		r = r.WithContext(context.WithValue(r.Context(), chi.RouteCtxKey, rctx))

		w := httptest.NewRecorder()

		h.AcceptRequest(w, r)

		if w.Code != http.StatusOK {
			t.Errorf("expected status 200, got %d: %s", w.Code, w.Body.String())
		}

		// Verify friendship was created
		areFriends, _ := repo.AreFriends(context.Background(), user1.ID, user2.ID)
		if !areFriends {
			t.Error("expected users to be friends after accepting request")
		}
	})

	t.Run("returns 404 for non-existent request", func(t *testing.T) {
		r := httptest.NewRequest("POST", "/api/friends/requests/00000000-0000-0000-0000-000000000000/accept", nil)
		r = withUserContext(r, user2.ID.String())

		rctx := chi.NewRouteContext()
		rctx.URLParams.Add("id", "00000000-0000-0000-0000-000000000000")
		r = r.WithContext(context.WithValue(r.Context(), chi.RouteCtxKey, rctx))

		w := httptest.NewRecorder()

		h.AcceptRequest(w, r)

		if w.Code != http.StatusNotFound {
			t.Errorf("expected status 404, got %d", w.Code)
		}
	})
}

func TestFriendshipHandler_RejectRequest(t *testing.T) {
	h, repo, cleanup := setupFriendshipHandler(t)
	defer cleanup()

	pool := testutil.GetTestDB(t)
	user1 := testutil.CreateTestUser(t, pool, "Alice")
	user2 := testutil.CreateTestUser(t, pool, "Bob")

	t.Run("rejects friend request", func(t *testing.T) {
		req, _ := repo.CreateFriendRequest(context.Background(), user1.ID, user2.ID)

		r := httptest.NewRequest("POST", "/api/friends/requests/"+req.ID.String()+"/reject", nil)
		r = withUserContext(r, user2.ID.String())

		rctx := chi.NewRouteContext()
		rctx.URLParams.Add("id", req.ID.String())
		r = r.WithContext(context.WithValue(r.Context(), chi.RouteCtxKey, rctx))

		w := httptest.NewRecorder()

		h.RejectRequest(w, r)

		if w.Code != http.StatusOK {
			t.Errorf("expected status 200, got %d: %s", w.Code, w.Body.String())
		}

		// Verify they're not friends
		areFriends, _ := repo.AreFriends(context.Background(), user1.ID, user2.ID)
		if areFriends {
			t.Error("expected users not to be friends after rejecting request")
		}
	})
}

func TestFriendshipHandler_RemoveFriend(t *testing.T) {
	h, repo, cleanup := setupFriendshipHandler(t)
	defer cleanup()

	pool := testutil.GetTestDB(t)
	user1 := testutil.CreateTestUser(t, pool, "Alice")
	user2 := testutil.CreateTestUser(t, pool, "Bob")

	// Create friendship
	req, _ := repo.CreateFriendRequest(context.Background(), user1.ID, user2.ID)
	repo.AcceptFriendRequest(context.Background(), req.ID, user2.ID)

	t.Run("removes friend successfully", func(t *testing.T) {
		r := httptest.NewRequest("DELETE", "/api/friends/"+user2.ID.String(), nil)
		r = withUserContext(r, user1.ID.String())

		rctx := chi.NewRouteContext()
		rctx.URLParams.Add("id", user2.ID.String())
		r = r.WithContext(context.WithValue(r.Context(), chi.RouteCtxKey, rctx))

		w := httptest.NewRecorder()

		h.RemoveFriend(w, r)

		if w.Code != http.StatusOK {
			t.Errorf("expected status 200, got %d: %s", w.Code, w.Body.String())
		}

		// Verify friendship was removed
		areFriends, _ := repo.AreFriends(context.Background(), user1.ID, user2.ID)
		if areFriends {
			t.Error("expected users not to be friends after removal")
		}
	})
}

func TestFriendshipHandler_ListPendingRequests(t *testing.T) {
	h, repo, cleanup := setupFriendshipHandler(t)
	defer cleanup()

	pool := testutil.GetTestDB(t)
	user1 := testutil.CreateTestUser(t, pool, "Alice")
	user2 := testutil.CreateTestUser(t, pool, "Bob")
	user3 := testutil.CreateTestUser(t, pool, "Charlie")

	// Create pending requests
	repo.CreateFriendRequest(context.Background(), user2.ID, user1.ID) // received
	repo.CreateFriendRequest(context.Background(), user1.ID, user3.ID) // sent

	t.Run("returns both received and sent requests", func(t *testing.T) {
		r := httptest.NewRequest("GET", "/api/friends/requests", nil)
		r = withUserContext(r, user1.ID.String())
		w := httptest.NewRecorder()

		h.ListPendingRequests(w, r)

		if w.Code != http.StatusOK {
			t.Errorf("expected status 200, got %d", w.Code)
		}

		var resp map[string]interface{}
		json.NewDecoder(w.Body).Decode(&resp)

		received := resp["received"].([]interface{})
		sent := resp["sent"].([]interface{})

		if len(received) != 1 {
			t.Errorf("expected 1 received request, got %d", len(received))
		}
		if len(sent) != 1 {
			t.Errorf("expected 1 sent request, got %d", len(sent))
		}
	})
}
