package handler_test

import (
	"encoding/json"
	"io"
	"log"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	lk "github.com/livekit/protocol/livekit"
	"google.golang.org/protobuf/proto"
	v1 "k8s.io/api/core/v1"
	"k8s.io/apimachinery/pkg/runtime"
	"k8s.io/apimachinery/pkg/types"
	"k8s.io/client-go/kubernetes/fake"
	ktest "k8s.io/client-go/testing"

	"shiba/internal/handler"
	"shiba/internal/livekit"
	"shiba/internal/middleware"
	"shiba/internal/models"
	"shiba/internal/nats"
	"shiba/internal/repository"
	"shiba/internal/service"
	"shiba/internal/testutil"
)

// Hold the first worker before Pod creation. Stop must not report success
// while that request can still create a worker, even across API replicas.
func TestBrowserCommandsDuringLaunch(t *testing.T) {
	ctx := t.Context()
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)
	defer testutil.CleanupDB(t, pool)
	rooms := repository.NewChatroomRepository(pool)
	calls := repository.NewCallRepository(pool)
	create := func(name string) *models.Call {
		user := testutil.CreateTestUser(t, pool, name)
		room := testutil.CreateTestChatroom(t, pool, user.ID, name)
		call := &models.Call{ChatroomID: room.ID, StartedBy: user.ID, LiveKitRoom: name}
		if err := calls.Create(ctx, call); err != nil {
			t.Fatal(err)
		}
		if _, err := calls.AddParticipant(ctx, call.ID, user.ID); err != nil {
			t.Fatal(err)
		}
		return call
	}
	slow, control := create("held"), create("control")
	held, release := make(chan struct{}), make(chan struct{})
	var first sync.Once
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		data, _ := io.ReadAll(r.Body)
		var req lk.RoomParticipantIdentity
		if err := proto.Unmarshal(data, &req); err != nil || !strings.HasSuffix(r.URL.Path, "/GetParticipant") {
			t.Error("unexpected media request")
			w.WriteHeader(400)
			return
		}
		if req.Room == slow.LiveKitRoom {
			first.Do(func() {
				close(held)
				select {
				case <-release:
				case <-r.Context().Done():
				}
			})
		}
		out, _ := proto.Marshal(&lk.ParticipantInfo{Permission: &lk.ParticipantPermission{CanPublishData: true}})
		w.Header().Set("Content-Type", "application/protobuf")
		w.Write(out)
	}))
	defer server.Close()
	unblock := sync.OnceFunc(func() { close(release) })
	defer unblock()
	media := livekit.NewClient(server.URL, "key", "secret")
	k := fake.NewSimpleClientset()
	k.PrependReactor("create", "pods", func(a ktest.Action) (bool, runtime.Object, error) {
		pod := a.(ktest.CreateAction).GetObject().(*v1.Pod)
		pod.UID = types.UID(uuid.NewString())
		pod.ResourceVersion = "1"
		return false, nil, nil
	})
	replica := func(rooms *repository.ChatroomRepository) http.Handler {
		workers := service.NewContainerService(calls, rooms, media, k, "browser")
		screens := service.NewCallService(calls, rooms, nil, media, workers)
		h := handler.NewCallHandler(screens, workers, nats.NewPublisher(&nats.Client{}, log.New(io.Discard, "", 0)))
		r := chi.NewRouter()
		r.Post("/{id}/start", h.StartBrowser)
		r.Post("/{id}/stop", h.StopBrowser)
		r.Get("/{id}/status", h.GetBrowserStatus)
		return r
	}
	a, b := replica(rooms), replica(repository.NewChatroomRepository(pool))
	do := func(r http.Handler, call *models.Call, user uuid.UUID, action string) *httptest.ResponseRecorder {
		method := "POST"
		if action == "status" {
			method = "GET"
		}
		req := httptest.NewRequestWithContext(middleware.WithUserID(ctx, user.String()), method, "/"+call.ID.String()+"/"+action, nil)
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		return w
	}
	check := func(w *httptest.ResponseRecorder, code int) {
		t.Helper()
		if w.Code != code {
			t.Errorf("expected %d, got %d", code, w.Code)
		}
	}
	check(do(b, control, control.StartedBy, "start"), 201)
	started := make(chan *httptest.ResponseRecorder, 1)
	go func() { started <- do(a, slow, slow.StartedBy, "start") }()
	select {
	case <-held:
	case <-time.After(3 * time.Second):
		t.Fatal("start did not reach LiveKit")
	}
	before := time.Now()
	stopped := do(b, slow, slow.StartedBy, "stop")
	t.Logf("stop while start held %d, %v", stopped.Code, time.Since(before))
	check(stopped, 409)
	check(do(b, slow, slow.StartedBy, "start"), 409)
	before = time.Now()
	status := do(b, control, control.StartedBy, "status")
	t.Logf("control status %d, %v", status.Code, time.Since(before))
	check(status, 200)
	var result struct {
		ChatroomID uuid.UUID `json:"chatroom_id"`
		Active     bool      `json:"is_active"`
	}
	if err := json.Unmarshal(status.Body.Bytes(), &result); err != nil || result.ChatroomID != control.ChatroomID || !result.Active {
		t.Error("missing active control room binding")
	}
	check(do(b, control, slow.StartedBy, "status"), 403)
	unblock()
	check(<-started, 201)
	check(do(b, slow, slow.StartedBy, "start"), 409)
	check(do(b, slow, slow.StartedBy, "stop"), 200)
	check(do(b, slow, slow.StartedBy, "stop"), 200)
	check(do(b, control, control.StartedBy, "stop"), 200)
	creates, deletes := 0, 0
	for _, a := range k.Actions() {
		if a.Matches("create", "pods") {
			creates++
		}
		if a.Matches("delete", "pods") {
			deletes++
			pre := a.(ktest.DeleteAction).GetDeleteOptions().Preconditions
			if pre == nil || pre.UID == nil || *pre.UID == "" {
				t.Error("missing UID on delete")
			}
		}
		if a.Matches("delete", "persistentvolumeclaims") {
			t.Error("stop removed a profile")
		}
	}
	if creates != 2 || deletes != 2 {
		t.Errorf("pod creates=%d deletes=%d", creates, deletes)
	}
}
