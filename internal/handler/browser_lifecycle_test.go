package handler_test

import (
	"context"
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
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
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

type browserFixture struct {
	small         *pgxpool.Pool
	a, b          http.Handler
	slow, control *models.Call
	create        func(string) *models.Call
	held          <-chan struct{}
	unblock       func()
	kube          *fake.Clientset
	pool          *pgxpool.Pool
}

func newBrowserFixture(t *testing.T, tracer pgx.QueryTracer) browserFixture {
	t.Helper()
	ctx := t.Context()
	pool := testutil.GetTestDB(t)
	t.Cleanup(pool.Close)
	testutil.CleanupDB(t, pool)
	t.Cleanup(func() { testutil.CleanupDB(t, pool) })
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
		if strings.HasSuffix(r.URL.Path, "/ListParticipants") {
			out, _ := proto.Marshal(&lk.ListParticipantsResponse{Participants: []*lk.ParticipantInfo{{Sid: "connected", Identity: control.StartedBy.String(), State: lk.ParticipantInfo_ACTIVE}}})
			w.Header().Set("Content-Type", "application/protobuf")
			w.Write(out)
			return
		}
		if strings.HasSuffix(r.URL.Path, "/DeleteRoom") {
			w.Header().Set("Content-Type", "application/protobuf")
			w.WriteHeader(200)
			return
		}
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
	t.Cleanup(server.Close)
	unblock := sync.OnceFunc(func() { close(release) })
	media := livekit.NewClient(server.URL, "key", "secret")
	k := fake.NewSimpleClientset()
	k.PrependReactor("create", "pods", func(a ktest.Action) (bool, runtime.Object, error) {
		pod := a.(ktest.CreateAction).GetObject().(*v1.Pod)
		pod.UID = types.UID(uuid.NewString())
		pod.ResourceVersion = "1"
		return false, nil, nil
	})
	replica := func(p *pgxpool.Pool) http.Handler {
		calls := repository.NewCallRepository(p)
		rooms := repository.NewChatroomRepository(p)
		workers := service.NewContainerService(calls, rooms, media, k, "browser")
		screens := service.NewCallService(calls, rooms, repository.NewUserRepository(p), media, workers)
		h := handler.NewCallHandler(screens, workers, nats.NewPublisher(&nats.Client{}, log.New(io.Discard, "", 0)))
		r := chi.NewRouter()
		r.Post("/{id}/join", h.JoinCall)
		r.Post("/{id}/leave", h.LeaveCall)
		r.Post("/{id}/call", h.StartCall)
		r.Post("/{id}/presence", h.ScreeningChanged)
		r.Post("/{id}/start", h.StartBrowser)
		r.Post("/{id}/stop", h.StopBrowser)
		r.Get("/{id}/status", h.GetBrowserStatus)
		return r
	}
	cfg := pool.Config()
	cfg.MaxConns = 2
	cfg.ConnConfig.Tracer = tracer
	small, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(small.Close)
	t.Cleanup(unblock)
	return browserFixture{
		small: small, pool: pool, a: replica(small), b: replica(pool),
		slow: slow, control: control, held: held, unblock: unblock, kube: k, create: create,
	}
}

func browserRequest(ctx context.Context, r http.Handler, call *models.Call, user uuid.UUID, action string) *httptest.ResponseRecorder {
	method := "POST"
	if action == "status" {
		method = "GET"
	}
	req := httptest.NewRequestWithContext(middleware.WithUserID(ctx, user.String()), method, "/"+call.ID.String()+"/"+action, nil)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	return w
}

func TestScreeningChangeRequiresParticipant(t *testing.T) {
	f := newBrowserFixture(t, nil)
	notify := func(user uuid.UUID) int { return browserRequest(t.Context(), f.a, f.control, user, "presence").Code }
	if got := notify(f.slow.StartedBy); got != 404 {
		t.Fatalf("non-member: %d", got)
	}
	if got := notify(f.control.StartedBy); got != 204 {
		t.Fatalf("publisher: %d", got)
	}
	if err := repository.NewCallRepository(f.pool).RemoveParticipant(t.Context(), f.control.ID, f.control.StartedBy); err != nil {
		t.Fatal(err)
	}
	if got := notify(f.control.StartedBy); got != 403 {
		t.Fatalf("departed: %d", got)
	}
}

// Hold the first worker before Pod creation. Stop must not report success
// while that request can still create a worker, even across API replicas.
func TestBrowserCommandsDuringLaunch(t *testing.T) {
	f := newBrowserFixture(t, nil)
	a, b, slow, control, held, unblock, k := f.a, f.b, f.slow, f.control, f.held, f.unblock, f.kube
	do := func(r http.Handler, call *models.Call, user uuid.UUID, action string) *httptest.ResponseRecorder {
		return browserRequest(t.Context(), r, call, user, action)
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

func TestReplacementAdmission(t *testing.T) {
	f := newBrowserFixture(t, nil)
	ctx, call := t.Context(), f.control
	calls := repository.NewCallRepository(f.pool)
	send := func(api http.Handler, action, key, value string, status int) string {
		t.Helper()
		path := "/" + call.ChatroomID.String() + "/" + action
		req := httptest.NewRequestWithContext(middleware.WithUserID(ctx, call.StartedBy.String()), "POST", path, nil)
		if key != "" {
			req.Header.Set(key, value)
		}
		w := httptest.NewRecorder()
		api.ServeHTTP(w, req)
		if w.Code != status {
			t.Fatalf("%s returned %d, want %d", action, w.Code, status)
		}
		var result struct {
			ID string `json:"admission_id"`
		}
		if w.Code == 200 {
			if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil {
				t.Fatal(err)
			}
		}
		return result.ID
	}
	if send(f.a, "join", "", "", 200) != "" {
		t.Fatal("legacy response gained an admission")
	}
	send(f.a, "call", "", "", 409)
	old := send(f.a, "join", "X-Call-Admission", "1", 200)
	if err := calls.SetParticipantMuted(ctx, call.ID, call.StartedBy, true); err != nil {
		t.Fatal(err)
	}
	before, err := calls.GetParticipant(ctx, call.ID, call.StartedBy)
	if err != nil {
		t.Fatal(err)
	}
	var stale repository.Admission
	if _, err := calls.PrepareAdmission(ctx, call.ChatroomID, call.StartedBy, &stale); err != nil {
		t.Fatal(err)
	}
	fresh := send(f.b, "call", "X-Call-Admission", "1", 200)
	if fresh == "" || old == "" || fresh == old {
		t.Fatal("admission was not rotated")
	}
	member, err := repository.NewChatroomRepository(f.pool).GetMember(ctx, call.ChatroomID, call.StartedBy)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := calls.AdmitParticipant(ctx, call.ID, member, stale); err != repository.ErrStaleAdmission {
		t.Fatalf("delayed join replaced the new admission: %v", err)
	}
	leave := "leave?call_id=" + call.ID.String()
	const header = "X-Call-Admission-ID"
	send(f.a, "leave", header, old, 400)
	send(f.a, leave, header, "malformed", 400)
	send(f.a, leave, header, old, 204)
	send(f.a, leave, "", "", 204)
	after, err := calls.GetParticipant(ctx, call.ID, call.StartedBy)
	if err != nil || after.ID != before.ID || !after.JoinedAt.Equal(before.JoinedAt) || !after.IsMuted || after.LeftAt != nil {
		t.Fatalf("replacement changed participant: %v", err)
	}
	send(f.b, leave, header, fresh, 200)
	send(f.b, leave, header, fresh, 204)
}
