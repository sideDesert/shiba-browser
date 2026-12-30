package service

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/livekit/protocol/auth"
	lk "github.com/livekit/protocol/livekit"
	"google.golang.org/protobuf/proto"
	v1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes/fake"

	"shiba/internal/livekit"
	"shiba/internal/models"
	"shiba/internal/repository"
	"shiba/internal/testutil"
)

func TestPersonalBrowser(t *testing.T) {
	ctx := context.Background()
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)
	alice := testutil.CreateTestUser(t, pool, "Alice")
	bob := testutil.CreateTestUser(t, pool, "Bob")
	rooms := repository.NewChatroomRepository(pool)
	calls := repository.NewCallRepository(pool)
	create := func(name string) *models.Call {
		room := testutil.CreateTestChatroom(t, pool, alice.ID, name)
		if err := rooms.AddMember(ctx, room.ID, bob.ID, models.RoleAdmin); err != nil {
			t.Fatal(err)
		}
		call := &models.Call{ChatroomID: room.ID, StartedBy: alice.ID, LiveKitRoom: name}
		if err := calls.Create(ctx, call); err != nil {
			t.Fatal(err)
		}
		for _, participant := range []*models.User{alice, bob} {
			if _, err := calls.AddParticipant(ctx, call.ID, participant.ID); err != nil {
				t.Fatal(err)
			}
		}
		return call
	}
	a, b := create("first"), create("second")
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasSuffix(r.URL.Path, "Participant") {
			t.Errorf("unexpected request %s", r.URL.Path)
		}
		data, _ := proto.Marshal(&lk.ParticipantInfo{Permission: &lk.ParticipantPermission{CanPublish: true, CanSubscribe: true}})
		w.Header().Set("Content-Type", "application/protobuf")
		w.Write(data)
	}))
	defer server.Close()
	k := fake.NewSimpleClientset()
	svc := NewContainerService(calls, rooms, livekit.NewClient(server.URL, "key", "secret"), k, "browser")
	rooms.BeforeOwnerChange = svc.BeforeOwnerChange
	if _, err := svc.StartBrowser(ctx, a.ID, bob.ID, ""); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.StartBrowser(ctx, a.ID, alice.ID, ""); !errors.Is(err, ErrBrowserAlreadyActive) {
		t.Fatalf("duplicate browser: %v", err)
	}
	if err := svc.StopBrowser(ctx, a.ID, alice.ID); !errors.Is(err, ErrCannotControlBrowser) {
		t.Fatalf("stopped another profile: %v", err)
	}
	if err := rooms.ChangeRole(ctx, a.ChatroomID, bob.ID, alice.ID, models.RoleMember); err != nil {
		t.Fatal(err)
	}
	if pod, err := svc.userPod(ctx, bob.ID); err != nil || pod == nil {
		t.Fatal("demotion interrupted the screening")
	}
	if err := svc.StopBrowser(ctx, a.ID, bob.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.StartBrowser(ctx, a.ID, bob.ID, ""); err != nil {
		t.Fatal(err)
	}
	if err := svc.StopBrowser(ctx, a.ID, bob.ID); err != nil {
		t.Fatal(err)
	}
	if err := rooms.ChangeRole(ctx, a.ChatroomID, bob.ID, alice.ID, models.RoleAdmin); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.StartBrowser(ctx, a.ID, alice.ID, ""); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.StartBrowser(ctx, a.ID, alice.ID, ""); !errors.Is(err, ErrBrowserAlreadyActive) {
		t.Fatal(err)
	}
	if _, err := svc.StartBrowser(ctx, b.ID, alice.ID, ""); !errors.Is(err, ErrBrowserInUse) {
		t.Fatal(err)
	}
	pod, err := svc.userPod(ctx, alice.ID)
	if err != nil || pod == nil {
		t.Fatal(err)
	}
	if pod.Labels[callLabel] != a.ID.String() || *pod.Spec.AutomountServiceAccountToken || pod.Spec.Volumes[0].PersistentVolumeClaim.ClaimName != browserPVCName(alice.ID) {
		t.Fatal("wrong pod identity or volume")
	}
	security := pod.Spec.SecurityContext
	if security == nil || security.RunAsUser == nil || *security.RunAsUser != 1000 ||
		security.RunAsGroup == nil || *security.RunAsGroup != 1000 ||
		security.FSGroup == nil || *security.FSGroup != 1000 ||
		security.FSGroupChangePolicy == nil || *security.FSGroupChangePolicy != v1.FSGroupChangeOnRootMismatch {
		t.Fatal("expected a fixed profile owner and conditional volume ownership setup")
	}
	resources := pod.Spec.Containers[0].Resources
	if resources.Limits.Cpu().MilliValue() != 3000 || resources.Requests.Cpu().MilliValue() != 250 {
		t.Fatalf("expected a 250m browser request and 3 CPU limit, got %v", resources)
	}
	if resources.Limits.Memory().Value() != 1792<<20 || resources.Requests.Memory().Cmp(*resources.Limits.Memory()) != 0 {
		t.Fatalf("expected a fully reserved 1792 MiB browser budget, got %v", resources)
	}
	for _, env := range pod.Spec.Containers[0].Env {
		if strings.HasSuffix(env.Name, "TOKEN") && (env.Value != "" || env.ValueFrom.SecretKeyRef == nil) {
			t.Fatal(env.Name)
		}
	}
	if err := svc.DeleteUserData(ctx, alice.ID, true); !errors.Is(err, repository.ErrOwnsRooms) {
		t.Fatal(err)
	}
	if err := rooms.ChangeRole(ctx, a.ChatroomID, alice.ID, bob.ID, models.RoleMember); err != nil {
		t.Fatal(err)
	}
	if err := svc.StopBrowser(ctx, a.ID, alice.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.StartBrowser(ctx, b.ID, alice.ID, ""); err != nil {
		t.Fatal(err)
	}
	if err := svc.StopBrowserInternal(ctx, a.ID); err != nil {
		t.Fatal(err)
	}
	if pod, err := svc.userPod(ctx, alice.ID); err != nil || pod == nil {
		t.Fatal("late cleanup removed wrong browser")
	}
	if _, err := svc.StartBrowser(ctx, a.ID, bob.ID, ""); err != nil {
		t.Fatal(err)
	}
	claims, err := k.CoreV1().PersistentVolumeClaims(browserNamespace).List(ctx, metav1.ListOptions{})
	if err != nil || len(claims.Items) != 2 {
		t.Fatalf("expected 2 profiles: %v", err)
	}
	if err := svc.DeleteUserData(ctx, bob.ID, false); err != nil {
		t.Fatal(err)
	}
	if _, err := NewChatroomService(rooms, calls, svc.livekit).LeaveWithReconciliation(ctx, b.ChatroomID, alice.ID); err != nil {
		t.Fatal(err)
	}
	if err := svc.DeleteUserData(ctx, alice.ID, true); err != nil {
		t.Fatal(err)
	}
	if _, err := calls.GetByID(ctx, b.ID); err != nil {
		t.Fatal(err)
	}
	claims, err = k.CoreV1().PersistentVolumeClaims(browserNamespace).List(ctx, metav1.ListOptions{})
	if err != nil || len(claims.Items) != 0 {
		t.Fatal("profiles survived deletion")
	}
}

func TestRejectMislabeledPVC(t *testing.T) {
	id := uuid.New()
	claim := &v1.PersistentVolumeClaim{ObjectMeta: metav1.ObjectMeta{Namespace: browserNamespace, Name: browserPVCName(id), Labels: map[string]string{userLabel: uuid.NewString()}}, Spec: v1.PersistentVolumeClaimSpec{AccessModes: []v1.PersistentVolumeAccessMode{v1.ReadWriteOncePod}}}
	s := NewContainerService(nil, nil, nil, fake.NewSimpleClientset(claim), "browser")
	if err := s.CreateUserPVCIfMissing(context.Background(), id); !errors.Is(err, ErrProfileUnavailable) {
		t.Fatal(err)
	}
}

func TestAdmissionMarksOnlyRunningBrowserOwner(t *testing.T) {
	ctx := t.Context()
	db := testutil.GetTestDB(t)
	defer db.Close()
	testutil.CleanupDB(t, db)
	owner := testutil.CreateTestUser(t, db, "Owner")
	guest := testutil.CreateTestUser(t, db, "Guest")
	room := testutil.CreateTestChatroom(t, db, owner.ID, "Screening")
	rooms := repository.NewChatroomRepository(db)
	if err := rooms.AddMember(ctx, room.ID, guest.ID, models.RoleMember); err != nil {
		t.Fatal(err)
	}
	calls := repository.NewCallRepository(db)
	call := &models.Call{ChatroomID: room.ID, StartedBy: owner.ID, LiveKitRoom: "test-room"}
	if err := calls.Create(ctx, call); err != nil {
		t.Fatal(err)
	}
	media := livekit.NewClient("http://127.0.0.1:1", "key", "secret")
	pod := startupPod(t, owner.ID, call.ID)
	pod.Status.Phase = v1.PodRunning
	for _, tc := range []struct {
		id             uuid.UUID
		stopping, want bool
	}{{owner.ID, false, true}, {guest.ID, false, false}, {owner.ID, true, false}} {
		if tc.stopping {
			now := metav1.Now()
			pod.DeletionTimestamp = &now
		}
		workers := NewContainerService(calls, rooms, media, fake.NewSimpleClientset(pod), "browser")
		svc := NewCallService(calls, rooms, repository.NewUserRepository(db), media, workers)
		member, err := rooms.GetMember(ctx, room.ID, tc.id)
		if err != nil {
			t.Fatal(err)
		}
		var next repository.Admission
		active, err := calls.PrepareAdmission(ctx, room.ID, tc.id, &next)
		if err != nil {
			t.Fatal(err)
		}
		result, err := svc.admit(ctx, active, member, next)
		if err != nil {
			t.Fatal(err)
		}
		verifier, err := auth.ParseAPIToken(result.Token)
		if err != nil {
			t.Fatal(err)
		}
		g, err := verifier.Verify("secret")
		if err != nil {
			t.Fatal(err)
		}
		if (g.Attributes["shiba.rosterSync"] == "pending") != tc.want {
			t.Fatalf("unexpected sync marker for %+v", tc)
		}
	}
}
