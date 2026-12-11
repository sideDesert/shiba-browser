package service_test

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	lk "github.com/livekit/protocol/livekit"
	"google.golang.org/protobuf/proto"
	"k8s.io/client-go/kubernetes/fake"

	"shiba/internal/livekit"
	"shiba/internal/models"
	"shiba/internal/repository"
	"shiba/internal/service"
	"shiba/internal/testutil"
)

func TestScreeningPresenceAfterDisconnect(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)
	ctx := context.Background()
	user := testutil.CreateTestUser(t, pool, "Host")
	room := testutil.CreateTestChatroom(t, pool, user.ID, "Club")
	calls := repository.NewCallRepository(pool)
	rooms := repository.NewChatroomRepository(pool)
	guest := testutil.CreateTestUser(t, pool, "Member")
	if err := rooms.AddMember(ctx, room.ID, guest.ID, models.RoleMember); err != nil {
		t.Fatal(err)
	}
	call := &models.Call{ChatroomID: room.ID, StartedBy: user.ID, LiveKitRoom: "club"}
	if err := calls.Create(ctx, call); err != nil {
		t.Fatal(err)
	}
	if _, err := calls.AddParticipant(ctx, call.ID, user.ID); err != nil {
		t.Fatal(err)
	}

	for _, active := range []bool{true, false} {
		participants := []*lk.ParticipantInfo{{Identity: "browser-worker", State: lk.ParticipantInfo_ACTIVE}}
		if active {
			participants = append(participants, &lk.ParticipantInfo{Identity: user.ID.String(), State: lk.ParticipantInfo_ACTIVE})
		}
		payload, err := proto.Marshal(&lk.ListParticipantsResponse{Participants: participants})
		if err != nil {
			t.Fatal(err)
		}
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/protobuf")
			if strings.HasSuffix(r.URL.Path, "/CreateRoom") {
				bytes, _ := proto.Marshal(&lk.Room{Name: call.LiveKitRoom})
				_, _ = w.Write(bytes)
				return
			}
			_, _ = w.Write(payload)
		}))
		media := livekit.NewClient(server.URL, "key", "secret")
		directory := service.NewChatroomService(rooms, calls, media)
		browsers := service.NewContainerService(calls, rooms, media, fake.NewSimpleClientset(), "browser")
		screens := service.NewCallService(calls, rooms, repository.NewUserRepository(pool), media, browsers)
		list, err := directory.GetUserChatrooms(ctx, user.ID)
		if err != nil || len(list) != 1 {
			t.Fatalf("room list: %v, %v", list, err)
		}
		screening, err := screens.GetScreening(ctx, room.ID, user.ID)
		defer server.Close()
		if active {
			if list[0].ScreeningViewers == nil || *list[0].ScreeningViewers != 1 || err != nil || len(screening.Participants) != 1 {
				t.Fatalf("connected host missing: %v, %v, %v", list[0], screening, err)
			}
		} else {
			if list[0].ScreeningViewers != nil || !errors.Is(err, repository.ErrCallNotFound) {
				t.Fatalf("a stale admission and worker must not count: %v, %v", list[0], err)
			}
			if _, err := screens.JoinCall(ctx, room.ID, guest.ID); !errors.Is(err, repository.ErrCallNotFound) {
				t.Fatalf("member joined empty screening: %v", err)
			}
			if err := calls.RemoveParticipant(ctx, call.ID, user.ID); err != nil {
				t.Fatal(err)
			}
			resumed, err := screens.StartCall(ctx, room.ID, user.ID)
			if err != nil || resumed.Call.ID != call.ID || resumed.Token == "" {
				t.Fatalf("host could not restart the empty screening: %v", err)
			}
		}
	}
}
