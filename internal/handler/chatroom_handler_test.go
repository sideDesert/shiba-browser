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
	"shiba/internal/models"
	"shiba/internal/repository"
	"shiba/internal/service"
	"shiba/internal/testutil"
)

func setupChatroomHandler(t *testing.T) (*handler.ChatroomHandler, *repository.ChatroomRepository, func()) {
	t.Helper()

	pool := testutil.GetTestDB(t)
	testutil.CleanupDB(t, pool)

	chatroomRepo := repository.NewChatroomRepository(pool)
	callRepo := repository.NewCallRepository(pool)
	chatroomService := service.NewChatroomService(chatroomRepo, callRepo, nil)
	chatroomHandler := handler.NewChatroomHandler(chatroomService, nil)

	cleanup := func() {
		testutil.CleanupDB(t, pool)
		pool.Close()
	}

	return chatroomHandler, chatroomRepo, cleanup
}

func TestChatroomHandler_Create(t *testing.T) {
	h, _, cleanup := setupChatroomHandler(t)
	defer cleanup()

	pool := testutil.GetTestDB(t)
	user := testutil.CreateTestUser(t, pool, "Alice")

	t.Run("creates chatroom successfully", func(t *testing.T) {
		body := map[string]string{"name": "My Room"}
		bodyBytes, _ := json.Marshal(body)

		r := httptest.NewRequest("POST", "/api/chatrooms", bytes.NewReader(bodyBytes))
		r = withUserContext(r, user.ID.String())
		r.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()

		h.Create(w, r)

		if w.Code != http.StatusCreated {
			t.Errorf("expected status 201, got %d: %s", w.Code, w.Body.String())
		}

		bodyResponse := w.Body.Bytes()
		var resp models.Chatroom
		if err := json.Unmarshal(bodyResponse, &resp); err != nil {
			t.Fatal(err)
		}

		if resp.Name != "My Room" {
			t.Errorf("expected name 'My Room', got %s", resp.Name)
		}
		if bytes.Contains(bodyResponse, []byte(`"invite_code"`)) {
			t.Error("create exposed the invite code")
		}
		if resp.MyRole != models.RoleAdmin {
			t.Errorf("expected admin role, got %s", resp.MyRole)
		}
	})

	t.Run("returns error for missing name", func(t *testing.T) {
		body := map[string]string{}
		bodyBytes, _ := json.Marshal(body)

		r := httptest.NewRequest("POST", "/api/chatrooms", bytes.NewReader(bodyBytes))
		r = withUserContext(r, user.ID.String())
		r.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()

		h.Create(w, r)

		if w.Code != http.StatusBadRequest {
			t.Errorf("expected status 400, got %d", w.Code)
		}
	})
}

func TestChatroomHandler_List(t *testing.T) {
	h, repo, cleanup := setupChatroomHandler(t)
	defer cleanup()

	pool := testutil.GetTestDB(t)
	user := testutil.CreateTestUser(t, pool, "Alice")

	room1 := &models.Chatroom{Name: "Room 1"}
	room2 := &models.Chatroom{Name: "Room 2"}
	repo.Create(context.Background(), room1, user.ID)
	repo.Create(context.Background(), room2, user.ID)

	t.Run("lists user's chatrooms", func(t *testing.T) {
		r := httptest.NewRequest("GET", "/api/chatrooms", nil)
		r = withUserContext(r, user.ID.String())
		w := httptest.NewRecorder()

		h.List(w, r)

		if w.Code != http.StatusOK {
			t.Errorf("expected status 200, got %d", w.Code)
		}

		var resp map[string]interface{}
		json.NewDecoder(w.Body).Decode(&resp)

		count := int(resp["count"].(float64))
		if count != 2 {
			t.Errorf("expected 2 chatrooms, got %d", count)
		}
	})
}

func TestChatroomHandler_Get(t *testing.T) {
	h, repo, cleanup := setupChatroomHandler(t)
	defer cleanup()

	pool := testutil.GetTestDB(t)
	user := testutil.CreateTestUser(t, pool, "Alice")
	other := testutil.CreateTestUser(t, pool, "Bob")

	chatroom := &models.Chatroom{Name: "Test Room"}
	repo.Create(context.Background(), chatroom, user.ID)

	t.Run("returns chatroom for member", func(t *testing.T) {
		r := httptest.NewRequest("GET", "/api/chatrooms/"+chatroom.ID.String(), nil)
		r = withUserContext(r, user.ID.String())

		rctx := chi.NewRouteContext()
		rctx.URLParams.Add("id", chatroom.ID.String())
		r = r.WithContext(context.WithValue(r.Context(), chi.RouteCtxKey, rctx))

		w := httptest.NewRecorder()

		h.Get(w, r)

		if w.Code != http.StatusOK {
			t.Errorf("expected status 200, got %d: %s", w.Code, w.Body.String())
		}
	})

	t.Run("returns 404 for non-member", func(t *testing.T) {
		r := httptest.NewRequest("GET", "/api/chatrooms/"+chatroom.ID.String(), nil)
		r = withUserContext(r, other.ID.String())

		rctx := chi.NewRouteContext()
		rctx.URLParams.Add("id", chatroom.ID.String())
		r = r.WithContext(context.WithValue(r.Context(), chi.RouteCtxKey, rctx))

		w := httptest.NewRecorder()

		h.Get(w, r)

		if w.Code != http.StatusNotFound {
			t.Errorf("expected status 404, got %d", w.Code)
		}
	})
}

func TestChatroomHandler_InviteAccess(t *testing.T) {
	h, repo, cleanup := setupChatroomHandler(t)
	defer cleanup()
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	ctx := context.Background()
	host := testutil.CreateTestUser(t, pool, "Host")
	room := testutil.CreateTestChatroom(t, pool, host.ID, "Movies")
	router := chi.NewRouter()
	router.Get("/", h.List)
	router.Get("/{id}", h.Get)
	router.Get("/{id}/invite", h.GetInvite)
	unauthenticated := httptest.NewRecorder()
	router.ServeHTTP(unauthenticated, httptest.NewRequest("GET", "/"+room.ID.String()+"/invite", nil))
	if unauthenticated.Code != http.StatusUnauthorized {
		t.Fatalf("anonymous invite request returned %d", unauthenticated.Code)
	}
	for _, tc := range []struct {
		name    string
		role    models.MemberRole
		allowed bool
	}{
		{"Host", models.RoleMaster, true}, {"Admin", models.RoleAdmin, true},
		{"Member", models.RoleMember, false}, {"Outsider", "", false}, {"Banned", models.RoleAdmin, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			user := host
			if tc.role != models.RoleMaster {
				user = testutil.CreateTestUser(t, pool, tc.name)
				if tc.role != "" {
					if err := repo.AddMember(ctx, room.ID, user.ID, tc.role); err != nil {
						t.Fatal(err)
					}
				}
			}
			if tc.name == "Banned" {
				if _, err := pool.Exec(ctx, "UPDATE chatroom_members SET is_banned=true WHERE chatroom_id=$1 AND user_id=$2", room.ID, user.ID); err != nil {
					t.Fatal(err)
				}
			}
			get := func(path string) *httptest.ResponseRecorder {
				w := httptest.NewRecorder()
				router.ServeHTTP(w, withUserContext(httptest.NewRequest("GET", path, nil), user.ID.String()))
				return w
			}
			path := "/" + room.ID.String()
			for _, url := range []string{"/", path} {
				w := get(url)
				if (tc.allowed || tc.role == models.RoleMember) && w.Code != http.StatusOK {
					t.Fatalf("%s returned %d", url, w.Code)
				}
				if bytes.Contains(w.Body.Bytes(), []byte("invite_code")) || bytes.Contains(w.Body.Bytes(), []byte(room.InviteCode)) {
					t.Fatalf("%s leaked code", url)
				}
			}
			w := get(path + "/invite")
			if !tc.allowed {
				if w.Code != 403 || bytes.Contains(w.Body.Bytes(), []byte(room.InviteCode)) {
					t.Fatalf("expected denial, got %d %s", w.Code, w.Body)
				}
				return
			}
			var response map[string]string
			if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &response) != nil || response["invite_code"] != room.InviteCode || w.Header().Get("Cache-Control") != "private, no-store" {
				t.Fatalf("unexpected invite %d %s", w.Code, w.Body)
			}
		})
	}
}

func TestChatroomHandler_Join(t *testing.T) {
	h, repo, cleanup := setupChatroomHandler(t)
	defer cleanup()

	pool := testutil.GetTestDB(t)
	creator := testutil.CreateTestUser(t, pool, "Alice")
	joiner := testutil.CreateTestUser(t, pool, "Bob")

	chatroom := &models.Chatroom{Name: "Test Room"}
	repo.Create(context.Background(), chatroom, creator.ID)

	t.Run("joins chatroom by invite code", func(t *testing.T) {
		r := httptest.NewRequest("POST", "/api/chatrooms/join/"+chatroom.InviteCode, nil)
		rctx := chi.NewRouteContext()
		rctx.URLParams.Add("code", chatroom.InviteCode)
		r = r.WithContext(context.WithValue(r.Context(), chi.RouteCtxKey, rctx))

		for _, user := range []*models.User{joiner, joiner, creator} {
			w := httptest.NewRecorder()
			h.Join(w, withUserContext(r, user.ID.String()))
			if w.Code != http.StatusOK || bytes.Contains(w.Body.Bytes(), []byte(`"invite_code"`)) {
				t.Fatalf("join returned %d: %s", w.Code, w.Body)
			}
			var joined models.Chatroom
			expected := models.RoleMember
			if user.ID == creator.ID {
				expected = models.RoleAdmin
			}
			if err := json.Unmarshal(w.Body.Bytes(), &joined); err != nil || joined.ID != chatroom.ID || joined.MyRole != expected {
				t.Fatalf("unexpected membership: %s", w.Body)
			}
		}
		isMember, _ := repo.IsMember(context.Background(), chatroom.ID, joiner.ID)
		if !isMember {
			t.Error("expected user to be member after joining")
		}
	})

	t.Run("returns error for invalid code", func(t *testing.T) {
		r := httptest.NewRequest("POST", "/api/chatrooms/join/invalid-code", nil)
		r = withUserContext(r, joiner.ID.String())

		rctx := chi.NewRouteContext()
		rctx.URLParams.Add("code", "invalid-code")
		r = r.WithContext(context.WithValue(r.Context(), chi.RouteCtxKey, rctx))

		w := httptest.NewRecorder()

		h.Join(w, r)

		if w.Code != http.StatusNotFound {
			t.Errorf("expected status 404, got %d", w.Code)
		}
	})
}

func TestChatroomHandler_Update(t *testing.T) {
	h, repo, cleanup := setupChatroomHandler(t)
	defer cleanup()

	pool := testutil.GetTestDB(t)
	master := testutil.CreateTestUser(t, pool, "Alice")
	member := testutil.CreateTestUser(t, pool, "Bob")

	chatroom := &models.Chatroom{Name: "Test Room"}
	repo.Create(context.Background(), chatroom, master.ID)
	repo.AddMember(context.Background(), chatroom.ID, member.ID, models.RoleMember)

	t.Run("master can update", func(t *testing.T) {
		body := map[string]string{"name": "Updated Room"}
		bodyBytes, _ := json.Marshal(body)

		r := httptest.NewRequest("PATCH", "/api/chatrooms/"+chatroom.ID.String(), bytes.NewReader(bodyBytes))
		r = withUserContext(r, master.ID.String())
		r.Header.Set("Content-Type", "application/json")

		rctx := chi.NewRouteContext()
		rctx.URLParams.Add("id", chatroom.ID.String())
		r = r.WithContext(context.WithValue(r.Context(), chi.RouteCtxKey, rctx))

		w := httptest.NewRecorder()

		h.Update(w, r)

		if w.Code != http.StatusOK {
			t.Errorf("expected status 200, got %d: %s", w.Code, w.Body.String())
		}
	})

	t.Run("member cannot update", func(t *testing.T) {
		body := map[string]string{"name": "Hacked Room"}
		bodyBytes, _ := json.Marshal(body)

		r := httptest.NewRequest("PATCH", "/api/chatrooms/"+chatroom.ID.String(), bytes.NewReader(bodyBytes))
		r = withUserContext(r, member.ID.String())
		r.Header.Set("Content-Type", "application/json")

		rctx := chi.NewRouteContext()
		rctx.URLParams.Add("id", chatroom.ID.String())
		r = r.WithContext(context.WithValue(r.Context(), chi.RouteCtxKey, rctx))

		w := httptest.NewRecorder()

		h.Update(w, r)

		if w.Code != http.StatusForbidden {
			t.Errorf("expected status 403, got %d", w.Code)
		}
	})
}

func TestChatroomHandler_Delete(t *testing.T) {
	h, repo, cleanup := setupChatroomHandler(t)
	defer cleanup()

	pool := testutil.GetTestDB(t)
	master := testutil.CreateTestUser(t, pool, "Alice")
	admin := testutil.CreateTestUser(t, pool, "Bob")

	chatroom := &models.Chatroom{Name: "Test Room"}
	repo.Create(context.Background(), chatroom, master.ID)
	repo.AddMember(context.Background(), chatroom.ID, admin.ID, models.RoleAdmin)

	viewer := testutil.CreateTestUser(t, pool, "viewer")
	if err := repo.AddMember(context.Background(), chatroom.ID, viewer.ID, models.RoleMember); err != nil {
		t.Fatal(err)
	}
	t.Run("member cannot delete", func(t *testing.T) {
		r := httptest.NewRequest("DELETE", "/api/chatrooms/"+chatroom.ID.String(), nil)
		r = withUserContext(r, viewer.ID.String())

		rctx := chi.NewRouteContext()
		rctx.URLParams.Add("id", chatroom.ID.String())
		r = r.WithContext(context.WithValue(r.Context(), chi.RouteCtxKey, rctx))

		w := httptest.NewRecorder()

		h.Delete(w, r)

		if w.Code != http.StatusForbidden {
			t.Errorf("expected status 403, got %d", w.Code)
		}
	})

	t.Run("promoted admin can delete", func(t *testing.T) {
		r := httptest.NewRequest("DELETE", "/api/chatrooms/"+chatroom.ID.String(), nil)
		r = withUserContext(r, admin.ID.String())

		rctx := chi.NewRouteContext()
		rctx.URLParams.Add("id", chatroom.ID.String())
		r = r.WithContext(context.WithValue(r.Context(), chi.RouteCtxKey, rctx))

		w := httptest.NewRecorder()

		h.Delete(w, r)

		if w.Code != http.StatusOK {
			t.Errorf("expected status 200, got %d: %s", w.Code, w.Body.String())
		}
	})
}

func TestChatroomHandler_Leave(t *testing.T) {
	h, repo, cleanup := setupChatroomHandler(t)
	defer cleanup()

	pool := testutil.GetTestDB(t)
	master := testutil.CreateTestUser(t, pool, "Alice")
	member := testutil.CreateTestUser(t, pool, "Bob")

	chatroom := &models.Chatroom{Name: "Test Room"}
	repo.Create(context.Background(), chatroom, master.ID)
	repo.AddMember(context.Background(), chatroom.ID, member.ID, models.RoleMember)

	t.Run("member can leave", func(t *testing.T) {
		r := httptest.NewRequest("POST", "/api/chatrooms/"+chatroom.ID.String()+"/leave", nil)
		r = withUserContext(r, member.ID.String())

		rctx := chi.NewRouteContext()
		rctx.URLParams.Add("id", chatroom.ID.String())
		r = r.WithContext(context.WithValue(r.Context(), chi.RouteCtxKey, rctx))

		w := httptest.NewRecorder()

		h.Leave(w, r)

		if w.Code != http.StatusOK {
			t.Errorf("expected status 200, got %d: %s", w.Code, w.Body.String())
		}
	})

	t.Run("master cannot leave", func(t *testing.T) {
		r := httptest.NewRequest("POST", "/api/chatrooms/"+chatroom.ID.String()+"/leave", nil)
		r = withUserContext(r, master.ID.String())

		rctx := chi.NewRouteContext()
		rctx.URLParams.Add("id", chatroom.ID.String())
		r = r.WithContext(context.WithValue(r.Context(), chi.RouteCtxKey, rctx))

		w := httptest.NewRecorder()

		h.Leave(w, r)

		if w.Code != http.StatusBadRequest {
			t.Errorf("expected status 400, got %d", w.Code)
		}
	})
}

func TestChatroomHandler_ListMembers(t *testing.T) {
	h, repo, cleanup := setupChatroomHandler(t)
	defer cleanup()

	pool := testutil.GetTestDB(t)
	master := testutil.CreateTestUser(t, pool, "Alice")
	member := testutil.CreateTestUser(t, pool, "Bob")

	chatroom := &models.Chatroom{Name: "Test Room"}
	repo.Create(context.Background(), chatroom, master.ID)
	repo.AddMember(context.Background(), chatroom.ID, member.ID, models.RoleMember)

	t.Run("lists members", func(t *testing.T) {
		r := httptest.NewRequest("GET", "/api/chatrooms/"+chatroom.ID.String()+"/members", nil)
		r = withUserContext(r, master.ID.String())

		rctx := chi.NewRouteContext()
		rctx.URLParams.Add("id", chatroom.ID.String())
		r = r.WithContext(context.WithValue(r.Context(), chi.RouteCtxKey, rctx))

		w := httptest.NewRecorder()

		h.ListMembers(w, r)

		if w.Code != http.StatusOK {
			t.Errorf("expected status 200, got %d", w.Code)
		}

		var resp map[string]interface{}
		json.NewDecoder(w.Body).Decode(&resp)

		count := int(resp["count"].(float64))
		if count != 2 {
			t.Errorf("expected 2 members, got %d", count)
		}
	})
}

func TestChatroomHandler_KickMember(t *testing.T) {
	h, repo, cleanup := setupChatroomHandler(t)
	defer cleanup()

	pool := testutil.GetTestDB(t)
	master := testutil.CreateTestUser(t, pool, "Alice")
	member := testutil.CreateTestUser(t, pool, "Bob")

	chatroom := &models.Chatroom{Name: "Test Room"}
	repo.Create(context.Background(), chatroom, master.ID)
	repo.AddMember(context.Background(), chatroom.ID, member.ID, models.RoleMember)

	t.Run("master can kick member", func(t *testing.T) {
		r := httptest.NewRequest("DELETE", "/api/chatrooms/"+chatroom.ID.String()+"/members/"+member.ID.String(), nil)
		r = withUserContext(r, master.ID.String())

		rctx := chi.NewRouteContext()
		rctx.URLParams.Add("id", chatroom.ID.String())
		rctx.URLParams.Add("uid", member.ID.String())
		r = r.WithContext(context.WithValue(r.Context(), chi.RouteCtxKey, rctx))

		w := httptest.NewRecorder()

		h.KickMember(w, r)

		if w.Code != http.StatusOK {
			t.Errorf("expected status 200, got %d: %s", w.Code, w.Body.String())
		}

		isMember, _ := repo.IsMember(context.Background(), chatroom.ID, member.ID)
		if isMember {
			t.Error("expected member to be kicked")
		}
	})
}

func TestChatroomHandler_BanMember(t *testing.T) {
	h, repo, cleanup := setupChatroomHandler(t)
	defer cleanup()

	pool := testutil.GetTestDB(t)
	master := testutil.CreateTestUser(t, pool, "Alice")
	member := testutil.CreateTestUser(t, pool, "Bob")

	chatroom := &models.Chatroom{Name: "Test Room"}
	repo.Create(context.Background(), chatroom, master.ID)
	repo.AddMember(context.Background(), chatroom.ID, member.ID, models.RoleMember)

	t.Run("master can ban member", func(t *testing.T) {
		r := httptest.NewRequest("POST", "/api/chatrooms/"+chatroom.ID.String()+"/members/"+member.ID.String()+"/ban", nil)
		r = withUserContext(r, master.ID.String())

		rctx := chi.NewRouteContext()
		rctx.URLParams.Add("id", chatroom.ID.String())
		rctx.URLParams.Add("uid", member.ID.String())
		r = r.WithContext(context.WithValue(r.Context(), chi.RouteCtxKey, rctx))

		w := httptest.NewRecorder()

		h.BanMember(w, r)

		if w.Code != http.StatusOK {
			t.Errorf("expected status 200, got %d: %s", w.Code, w.Body.String())
		}

		isMember, _ := repo.IsMember(context.Background(), chatroom.ID, member.ID)
		if isMember {
			t.Error("expected banned member to not show as active member")
		}
	})
}

func TestChatroomHandler_UpdateMemberRole(t *testing.T) {
	h, repo, cleanup := setupChatroomHandler(t)
	defer cleanup()

	pool := testutil.GetTestDB(t)
	master := testutil.CreateTestUser(t, pool, "Alice")
	member := testutil.CreateTestUser(t, pool, "Bob")

	chatroom := &models.Chatroom{Name: "Test Room"}
	repo.Create(context.Background(), chatroom, master.ID)
	repo.AddMember(context.Background(), chatroom.ID, member.ID, models.RoleMember)

	t.Run("master can promote to admin", func(t *testing.T) {
		body := map[string]string{"role": "admin"}
		bodyBytes, _ := json.Marshal(body)

		r := httptest.NewRequest("PATCH", "/api/chatrooms/"+chatroom.ID.String()+"/members/"+member.ID.String(), bytes.NewReader(bodyBytes))
		r = withUserContext(r, master.ID.String())
		r.Header.Set("Content-Type", "application/json")

		rctx := chi.NewRouteContext()
		rctx.URLParams.Add("id", chatroom.ID.String())
		rctx.URLParams.Add("uid", member.ID.String())
		r = r.WithContext(context.WithValue(r.Context(), chi.RouteCtxKey, rctx))

		w := httptest.NewRecorder()

		h.UpdateMemberRole(w, r)

		if w.Code != http.StatusOK {
			t.Errorf("expected status 200, got %d: %s", w.Code, w.Body.String())
		}

		m, _ := repo.GetMember(context.Background(), chatroom.ID, member.ID)
		if m.Role != models.RoleAdmin {
			t.Errorf("expected role admin, got %s", m.Role)
		}
	})
}
