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
			if screening.BrowserRevision == "" || screening.BrowserRevision != screening.Participants[0].BrowserRevision {
				t.Fatal("missing own launch revision")
			}
			view, err := screens.GetScreening(ctx, room.ID, guest.ID)
			if err != nil || view.BrowserRevision != "" {
				t.Fatal("guest received host launch revision", err)
			}
			if err := browsers.StopBrowser(ctx, call.ID, user.ID); err != nil {
				t.Fatal(err)
			}
			if _, err := browsers.StartBrowser(ctx, call.ID, user.ID, screening.BrowserRevision); !errors.Is(err, repository.ErrBrowserBusy) {
				t.Fatal("accepted an earlier launch revision", err)
			}
			next, err := screens.GetScreening(ctx, room.ID, user.ID)
			if err != nil || next.BrowserRevision == "" || next.BrowserRevision == screening.BrowserRevision {
				t.Fatal("missing new revision after stop", err)
			}
			_, err = rooms.WithBrowserOwner(ctx, user.ID, call.ID, next.BrowserRevision, func(string) error { return nil })
			if err != nil {
				t.Fatal(err)
			}
		} else {
			if list[0].ScreeningViewers != nil || !errors.Is(err, repository.ErrCallNotFound) {
				t.Fatalf("a stale admission and worker must not count: %v, %v", list[0], err)
			}
			if _, err := screens.JoinCall(ctx, room.ID, guest.ID, nil); !errors.Is(err, repository.ErrCallNotFound) {
				t.Fatalf("member joined empty screening: %v", err)
			}
			if _, err := screens.JoinCall(ctx, room.ID, user.ID, nil); !errors.Is(err, repository.ErrCallNotFound) {
				t.Fatalf("join restarted an empty screening as admin: %v", err)
			}
			if err := calls.RemoveParticipant(ctx, call.ID, user.ID); err != nil {
				t.Fatal(err)
			}
			resumed, _, err := screens.StartCall(ctx, room.ID, guest.ID, nil)
			if err != nil || resumed.Call.ID != call.ID || resumed.Token == "" {
				t.Fatalf("member could not restart the empty screening: %v", err)
			}
			if err := screens.EndCall(ctx, call.ID, guest.ID); !errors.Is(err, service.ErrCannotEndCall) {
				t.Fatalf("member ending the call: %v", err)
			}
		}
	}
}

// All three users have admission rows. Only connected humans can make Join valid.
func TestThreePlayerPresenceAndAdmissionAgree(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)
	ctx := context.Background()
	rooms := repository.NewChatroomRepository(pool)
	calls := repository.NewCallRepository(pool)
	host := testutil.CreateTestUser(t, pool, "Host")
	room := testutil.CreateTestChatroom(t, pool, host.ID, "Club")
	call := &models.Call{ChatroomID: room.ID, StartedBy: host.ID, LiveKitRoom: "club"}
	if err := calls.Create(ctx, call); err != nil {
		t.Fatal(err)
	}
	players := []*models.User{host, testutil.CreateTestUser(t, pool, "Guest"), testutil.CreateTestUser(t, pool, "Observer")}
	for _, player := range players {
		if player != host {
			if err := rooms.AddMember(ctx, room.ID, player.ID, models.RoleMember); err != nil {
				t.Fatal(err)
			}
		}
		if _, err := calls.AddParticipant(ctx, call.ID, player.ID); err != nil {
			t.Fatal(err)
		}
	}

	states := []lk.ParticipantInfo_State{lk.ParticipantInfo_DISCONNECTED, lk.ParticipantInfo_JOINING, lk.ParticipantInfo_ACTIVE}
	for combination := 0; combination < 27; combination++ {
		var people []*lk.ParticipantInfo
		connected := 0
		index := combination
		for _, player := range players {
			state := states[index%len(states)]
			index /= len(states)
			people = append(people, &lk.ParticipantInfo{Identity: player.ID.String(), State: state})
			if state == lk.ParticipantInfo_ACTIVE {
				connected++
			}
		}
		for _, streaming := range []bool{false, true} {
			browser := &lk.ParticipantInfo{Identity: "browser-worker", State: lk.ParticipantInfo_ACTIVE,
				Tracks: []*lk.TrackInfo{{Type: lk.TrackType_VIDEO, Muted: !streaming}}}
			payload, err := proto.Marshal(&lk.ListParticipantsResponse{Participants: append(people, browser)})
			if err != nil {
				t.Fatal(err)
			}
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "application/protobuf")
				_, _ = w.Write(payload)
			}))
			media := livekit.NewClient(server.URL, "key", "secret")
			directory := service.NewChatroomService(rooms, calls, media)
			browsers := service.NewContainerService(calls, rooms, media, fake.NewSimpleClientset(), "browser")
			screens := service.NewCallService(calls, rooms, repository.NewUserRepository(pool), media, browsers)
			want := "idle"
			if connected > 0 {
				want = "call"
				if streaming {
					want = "screening"
				}
			}
			for _, player := range players {
				list, err := directory.GetUserChatrooms(ctx, player.ID)
				if err != nil || len(list) != 1 || list[0].ScreeningState != want {
					t.Fatalf("case %d, %s: want %s, got %v, %v", combination, player.DisplayName, want, list, err)
				}
				count := list[0].ScreeningViewers
				if connected == 0 && count != nil || connected > 0 && (count == nil || *count != connected) {
					t.Fatalf("case %d: expected %d viewers", combination, connected)
				}
				current, readErr := screens.GetScreening(ctx, room.ID, player.ID)
				joined, joinErr := screens.JoinCall(ctx, room.ID, player.ID, nil)
				if connected == 0 {
					if !errors.Is(readErr, repository.ErrCallNotFound) || !errors.Is(joinErr, repository.ErrCallNotFound) {
						t.Fatalf("idle room allowed read or join for %s: %v, %v", player.DisplayName, readErr, joinErr)
					}
				} else if readErr != nil || joinErr != nil || len(current.Participants) != connected || joined.Call.ID != current.ID {
					t.Fatalf("case %d, %s: live room disagrees with admission: %v, %v", combination, player.DisplayName, readErr, joinErr)
				}
			}
			server.Close()
		}
	}
}
