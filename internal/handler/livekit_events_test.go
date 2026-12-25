package handler

import (
	"crypto/sha256"
	"encoding/base64"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/livekit/protocol/auth"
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
	hook := LiveKitEvents("key", "secret", func(id uuid.UUID) { seen = append(seen, id) })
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
