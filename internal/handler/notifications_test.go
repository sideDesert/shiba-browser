package handler_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"

	"shiba/internal/handler"
	"shiba/internal/middleware"
	"shiba/internal/repository"
	"shiba/internal/testutil"
)

func TestNotificationCommands(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	user := testutil.CreateTestUser(t, pool, uuid.NewString()).ID
	sender := testutil.CreateTestUser(t, pool, uuid.NewString()).ID
	request, err := repository.NewFriendshipRepository(pool).CreateFriendRequest(t.Context(), sender, user)
	if err != nil {
		t.Fatal(err)
	}
	handle := handler.Notifications(repository.Notifications{Pool: pool})
	call := func(path, body string, want int) string {
		t.Helper()
		method := http.MethodGet
		if body != "" {
			method = http.MethodPost
		}
		r := httptest.NewRequest(method, "/api/notifications"+path, strings.NewReader(body))
		w := httptest.NewRecorder()
		handle(w, r.WithContext(middleware.WithUserID(r.Context(), user.String())))
		if w.Code != want {
			t.Fatalf("got %d: %s", w.Code, w.Body.String())
		}
		return strings.TrimSpace(w.Body.String())
	}
	call("?panel=1&before=invalid", "", 400)
	call("", `{"action":"dismiss","kind":"request","scope":"invalid","id":"`+request.ID.String()+`"}`, 400)
	result := call("", `{"action":"dismiss","kind":"request","scope":"item","id":"`+request.ID.String()+`"}`, 200)
	var ack struct {
		Batch uuid.UUID `json:"batch"`
	}
	if err := json.Unmarshal([]byte(result), &ack); err != nil {
		t.Fatal(err)
	}
	if got := call("?panel=1", "", 200); got != "[]" {
		t.Fatal(got)
	}
	if got := call("", "", 200); !strings.Contains(got, request.ID.String()) {
		t.Fatal("dismissal removed pending request")
	}
	call("", `{"action":"undo","id":"`+ack.Batch.String()+`"}`, 204)
	if got := call("?panel=1", "", 200); !strings.Contains(got, request.ID.String()) {
		t.Fatal(got)
	}
}
