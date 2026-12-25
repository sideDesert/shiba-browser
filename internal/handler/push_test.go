package handler_test

import (
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"

	webpush "github.com/SherClockHolmes/webpush-go"
	"github.com/google/uuid"
	"shiba/internal/handler"
	"shiba/internal/middleware"
	"shiba/internal/testutil"
)

func TestPushDevices(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	user := testutil.CreateTestUser(t, pool, uuid.NewString()).ID
	other := testutil.CreateTestUser(t, pool, uuid.NewString()).ID
	_, public, err := webpush.GenerateVAPIDKeys()
	if err != nil {
		t.Fatal(err)
	}
	h := handler.Push(pool, public)
	call := func(who uuid.UUID, method, device, body string, status int) map[string]string {
		t.Helper()
		r := httptest.NewRequest(method, "/api/notifications/push", strings.NewReader(body))
		r.Header.Set("X-Push-Device", device)
		w := httptest.NewRecorder()
		h(w, r.WithContext(middleware.WithUserID(r.Context(), who.String())))
		if w.Code != status {
			t.Fatalf("got %d: %s", w.Code, w.Body)
		}
		var result map[string]string
		if status == 200 {
			if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil {
				t.Fatal(err)
			}
		}
		return result
	}
	endpoint := "https://fcm.googleapis.com/fcm/send/" + uuid.NewString()
	body := `{"endpoint":"` + endpoint + `","keys":{"p256dh":"` + public + `","auth":"AAAAAAAAAAAAAAAAAAAAAA"}}`
	call(user, "POST", "", strings.Replace(body, endpoint, "https://localhost/test", 1), 400)
	id := call(user, "POST", "", body, 200)["device"]
	if call(other, "GET", id, "", 200)["endpoint"] != "" {
		t.Fatal("another user saw endpoint")
	}
	call(other, "DELETE", id, "", 204)
	if call(user, "GET", id, "", 200)["endpoint"] != endpoint {
		t.Fatal("missing endpoint")
	}
	call(user, "DELETE", id, "", 204)
	if call(user, "GET", id, "", 200)["endpoint"] != "" {
		t.Fatal("still subscribed")
	}
}
