package handler

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/livekit/protocol/auth"
	"github.com/livekit/protocol/livekit"
)

func TestLiveKitEvents(t *testing.T) {
	id := uuid.New()
	body := `{"event":"track_published","room":{"name":"chatroom-` + id.String() + `-12345678"}}`
	hash := sha256.Sum256([]byte(body))
	token, err := auth.NewAccessToken("key", "secret").SetSha256(base64.StdEncoding.EncodeToString(hash[:])).ToJWT()
	if err != nil {
		t.Fatal(err)
	}
	var seen []uuid.UUID
	hook := LiveKitEvents("key", "secret", func(id uuid.UUID) { seen = append(seen, id) }, func(context.Context, string, *livekit.ParticipantInfo) { t.Fatal("unexpected join") })
	for _, input := range []string{body, body + " "} {
		r := httptest.NewRequest("POST", "/", strings.NewReader(input))
		r.Header.Set("Authorization", token)
		w := httptest.NewRecorder()
		hook(w, r)
		if input == body && w.Code != 204 || input != body && w.Code != 401 {
			t.Fatalf("status %d", w.Code)
		}
	}
	if len(seen) != 1 || seen[0] != id {
		t.Fatalf("invalidations %v", seen)
	}
}

func TestOwnerSyncRequiresSignedJoin(t *testing.T) {
	room := "chatroom-" + uuid.NewString() + "-12345678"
	var calls int
	hook := LiveKitEvents("key", "secret", func(uuid.UUID) {}, func(_ context.Context, name string, p *livekit.ParticipantInfo) {
		if name != room || p.GetSid() != "current" {
			t.Error("wrong join")
		}
		calls++
	})
	body := `{"event":"participant_joined","room":{"name":"` + room + `"},"participant":{"sid":"current"}}`
	digest := sha256.Sum256([]byte(body))
	token, err := auth.NewAccessToken("key", "secret").SetSha256(base64.StdEncoding.EncodeToString(digest[:])).ToJWT()
	if err != nil {
		t.Fatal(err)
	}
	for _, input := range []string{body, body + " "} {
		r := httptest.NewRequest("POST", "/", strings.NewReader(input))
		r.Header.Set("Authorization", token)
		hook(httptest.NewRecorder(), r)
	}
	if calls != 1 {
		t.Fatalf("joined %d times", calls)
	}
}
