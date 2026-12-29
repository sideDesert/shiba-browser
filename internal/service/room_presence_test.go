package service

import (
	"context"
	"testing"

	"github.com/google/uuid"

	"shiba/internal/livekit"
	"shiba/internal/models"
)

func TestRoomPresenceTransitions(t *testing.T) {
	room := new(models.Chatroom)
	for _, step := range []struct {
		viewers   int
		streaming bool
		err       error
		want      string
	}{
		{0, false, nil, "idle"},
		{1, false, nil, "call"},
		{2, true, nil, "screening"},
		{2, false, nil, "call"},
		{0, true, nil, "idle"},
		{0, false, context.DeadlineExceeded, ""},
		{1, true, nil, "screening"},
	} {
		var screen *livekit.Screen
		if step.streaming {
			screen = &livekit.Screen{HostID: uuid.New()}
		}
		setRoomPresence(room, step.viewers, screen, step.err)
		if step.want == "screening" {
			if room.ScreeningHostID == nil || *room.ScreeningHostID != screen.HostID {
				t.Fatal("missing host")
			}
		} else if room.ScreeningHostID != nil {
			t.Fatal("stale host")
		}
		if room.ScreeningState != step.want || room.PresenceUnavailable != (step.err != nil) {
			t.Fatalf("%+v: got %+v", step, room)
		}
		if step.viewers == 0 && room.ScreeningViewers != nil || step.viewers > 0 && (room.ScreeningViewers == nil || *room.ScreeningViewers != step.viewers) {
			t.Fatalf("wrong viewer count after %+v", step)
		}
	}
}
