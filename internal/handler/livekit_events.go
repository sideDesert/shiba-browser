package handler

import (
	"context"
	"net/http"
	"strings"

	"github.com/google/uuid"
	"github.com/livekit/protocol/auth"
	"github.com/livekit/protocol/livekit"
	"github.com/livekit/protocol/webhook"
)

// LiveKit events can arrive late or more than once. The current roster is authoritative.
func LiveKitEvents(key, secret string, changed func(uuid.UUID), joined func(context.Context, string, *livekit.ParticipantInfo)) http.HandlerFunc {
	provider := auth.NewSimpleKeyProvider(key, secret)
	return func(w http.ResponseWriter, r *http.Request) {
		r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
		event, err := webhook.ReceiveWebhookEvent(r, provider)
		if err != nil {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		switch event.Event {
		case webhook.EventParticipantJoined, webhook.EventParticipantLeft, webhook.EventTrackPublished, webhook.EventTrackUnpublished, webhook.EventRoomFinished:
			// CallService names rooms chatroom-<uuid>-<session>.
			name, ok := strings.CutPrefix(event.GetRoom().GetName(), "chatroom-")
			if ok && len(name) == 45 && name[36] == '-' {
				if id, err := uuid.Parse(name[:36]); err == nil {
					changed(id)
					if event.Event == webhook.EventParticipantJoined {
						joined(r.Context(), event.Room.Name, event.Participant)
					}
				}
			}
		}
		w.WriteHeader(http.StatusNoContent)
	}
}
