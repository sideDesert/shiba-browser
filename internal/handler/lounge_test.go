package handler

import (
	"context"
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
	"shiba/internal/middleware"
	"shiba/internal/testutil"
)

func TestLoungePrivacy(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	ctx := context.Background()
	create := func() uuid.UUID { return testutil.CreateTestUser(t, pool, uuid.NewString()).ID }
	a, b, c := create(), create(), create()
	room := testutil.CreateTestChatroom(t, pool, a, "Lounge").ID
	defer pool.Exec(ctx, "DELETE FROM users WHERE id=ANY($1)", []uuid.UUID{a, b, c})
	exec := func(s string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, s, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec("INSERT INTO friendships(user_id,friend_id) VALUES($1,$2),($2,$1)", a, b)
	exec("INSERT INTO chatroom_members(chatroom_id,user_id) VALUES($1,$2)", room, b)
	l := Lounge{pool}
	call := func(user uuid.UUID, method, path, body string, status int) string {
		t.Helper()
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		if user != uuid.Nil {
			req = req.WithContext(middleware.WithUserID(ctx, user.String()))
		}
		rec := httptest.NewRecorder()
		if strings.HasPrefix(path, "/icons") {
			l.Icons(rec, req)
		} else {
			l.Images(rec, req)
		}
		if rec.Code != status {
			t.Fatalf("%s %s got %d want %d", method, path, rec.Code, status)
		}
		if rec.Header().Get("Cache-Control") != "private, no-store" {
			t.Fatal("cacheable")
		}
		return rec.Body.String()
	}
	call(a, "PATCH", "/icons", `{"icon":"unknown"}`, 400)
	call(a, "PATCH", "/icons", `{"icon":"leaf"}`, 200)
	if !strings.Contains(call(b, "GET", "/icons?ids="+a.String(), "", 200), "leaf") {
		t.Fatal("icon missing")
	}
	call(a, "PATCH", "/icons", `{"icon":""}`, 200)
	if strings.Contains(call(b, "GET", "/icons?ids="+a.String(), "", 200), "leaf") {
		t.Fatal("reset failed")
	}
	for _, group := range []bool{false, true} {
		target := "/images?kind=direct&target=" + b.String()
		if group {
			target = "/images?kind=group&target=" + room.String()
		}
		data := "RIFF0000WEBPVP8 "
		call(c, "POST", target, data, 403)
		var image struct{ ID string }
		if err := json.Unmarshal([]byte(call(a, "POST", target, data, 201)), &image); err != nil {
			t.Fatal(err)
		}
		path := "/images?id=" + image.ID
		call(b, "GET", path, "", 404)
		content := "hello [image:" + image.ID + "]"
		if group {
			exec("INSERT INTO chat_messages(chatroom_id,user_id,content) VALUES($1,$2,$3)", room, a, content)
		} else {
			exec("INSERT INTO direct_messages(sender_id,recipient_id,content) VALUES($1,$2,$3)", a, b, content)
		}
		call(uuid.Nil, "GET", path, "", 401)
		call(c, "GET", path, "", 404)
		call(a, "GET", path, "", 200)
		if call(b, "GET", path, "", 200) != data {
			t.Fatal("bad image")
		}
		if group {
			exec("DELETE FROM chatroom_members WHERE chatroom_id=$1 AND user_id=$2", room, b)
		} else {
			exec("DELETE FROM friendships WHERE user_id=$1 AND friend_id=$2", a, b)
		}
		call(b, "GET", path, "", 404)
	}
}
