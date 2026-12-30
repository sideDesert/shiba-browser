package service

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	lk "github.com/livekit/protocol/livekit"
	"google.golang.org/protobuf/proto"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/types"
	"k8s.io/client-go/kubernetes/fake"

	"shiba/internal/livekit"
	"shiba/internal/models"
	"shiba/internal/repository"
	"shiba/internal/testutil"
)

func TestBrowserOwnerGrace(t *testing.T) {
	ctx := context.Background()
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)
	alice := testutil.CreateTestUser(t, pool, "Alice")
	bob := testutil.CreateTestUser(t, pool, "Bob")
	creator := testutil.CreateTestUser(t, pool, "Creator")
	room := testutil.CreateTestChatroom(t, pool, creator.ID, "Club")
	rooms := repository.NewChatroomRepository(pool)
	if err := rooms.AddMember(ctx, room.ID, alice.ID, models.RoleMember); err != nil {
		t.Fatal(err)
	}
	if err := rooms.AddMember(ctx, room.ID, bob.ID, models.RoleMember); err != nil {
		t.Fatal(err)
	}
	calls := repository.NewCallRepository(pool)
	call := &models.Call{ChatroomID: room.ID, StartedBy: alice.ID, LiveKitRoom: "club"}
	if err := calls.Create(ctx, call); err != nil {
		t.Fatal(err)
	}
	for _, participant := range []*models.User{alice, bob} {
		if _, err := calls.AddParticipant(ctx, call.ID, participant.ID); err != nil {
			t.Fatal(err)
		}
	}

	var bobPresent, unavailable, rejoinAfterSnapshot, failAfterSnapshot atomic.Bool
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var response proto.Message = &lk.ParticipantInfo{Permission: &lk.ParticipantPermission{CanPublishData: true}}
		if strings.HasSuffix(r.URL.Path, "/ListParticipants") {
			if unavailable.Load() {
				w.WriteHeader(http.StatusServiceUnavailable)
				return
			}
			viewers := []*lk.ParticipantInfo{{Identity: alice.ID.String(), State: lk.ParticipantInfo_ACTIVE}}
			if bobPresent.Load() {
				viewers = append(viewers, &lk.ParticipantInfo{Identity: bob.ID.String(), State: lk.ParticipantInfo_ACTIVE})
			}
			response = &lk.ListParticipantsResponse{Participants: viewers}
			if rejoinAfterSnapshot.Swap(false) {
				bobPresent.Store(true)
			}
			if failAfterSnapshot.Swap(false) {
				unavailable.Store(true)
			}
		}
		data, _ := proto.Marshal(response)
		w.Header().Set("Content-Type", "application/protobuf")
		w.Write(data)
	}))
	defer server.Close()
	k := fake.NewSimpleClientset()
	svc := NewContainerService(calls, rooms, livekit.NewClient(server.URL, "key", "secret"), k, "browser")
	if _, err := svc.StartBrowser(ctx, call.ID, bob.ID, ""); err != nil {
		t.Fatal(err)
	}
	absent := make(map[types.UID]time.Time)
	check := func(second int64) {
		t.Helper()
		err := svc.sweepBrowsers(ctx, absent, func() time.Time { return time.Unix(second, 0) })
		if (err != nil) != unavailable.Load() {
			t.Fatalf("cleanup at %d: %v", second, err)
		}
	}
	check(0)
	check(29)
	bobPresent.Store(true)
	check(30)
	if len(absent) != 0 {
		t.Fatal("rejoining did not cancel cleanup")
	}
	bobPresent.Store(false)
	check(35)
	unavailable.Store(true)
	check(65)
	if len(absent) != 0 {
		t.Fatal("failed presence check counted as absence")
	}
	unavailable.Store(false)
	check(70)
	// A replacement pod with the same name gets its own grace period.
	pod, err := svc.userPod(ctx, bob.ID)
	if err != nil || pod == nil {
		t.Fatalf("browser stopped during grace or failed presence check: %v", err)
	}
	pod.UID = "replacement"
	if _, err := k.CoreV1().Pods(browserNamespace).Update(ctx, pod, metav1.UpdateOptions{}); err != nil {
		t.Fatal(err)
	}
	check(100)
	check(129)
	if _, err := svc.StartBrowser(ctx, call.ID, alice.ID, ""); !errors.Is(err, ErrBrowserAlreadyActive) {
		t.Fatalf("browser released too early: %v", err)
	}
	rejoinAfterSnapshot.Store(true)
	check(130)
	if len(absent) != 0 {
		t.Fatal("return during an expired check did not reset absence")
	}
	bobPresent.Store(false)
	check(131)
	failAfterSnapshot.Store(true)
	check(161)
	if len(absent) != 0 {
		t.Fatal("failed confirmation did not reset absence")
	}
	unavailable.Store(false)
	check(162)
	check(191)
	for _, action := range k.Actions() {
		if action.Matches("delete", "pods") {
			t.Fatal("requested deletion before a full confirmed absence")
		}
	}
	check(192)
	if _, err := svc.StartBrowser(ctx, call.ID, alice.ID, ""); err != nil {
		t.Fatalf("next viewer could not launch a browser: %v", err)
	}
}
