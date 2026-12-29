package handler_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"shiba/internal/middleware"
	"shiba/internal/models"
	"shiba/internal/repository"
)

// The database trace is a barrier, not a timer. Stop should run only after the
// target Start has read its membership, but before it can take the owner lock.
type queueTrace struct{}
type queuedRead struct{}
type queuedRequest struct{}

func (queueTrace) TraceQueryStart(ctx context.Context, _ *pgx.Conn, d pgx.TraceQueryStartData) context.Context {
	if strings.Contains(d.SQL, "chatroom_members") && ctx.Value(queuedRequest{}) != nil {
		return context.WithValue(ctx, queuedRead{}, true)
	}
	return ctx
}

func (queueTrace) TraceQueryEnd(ctx context.Context, _ *pgx.Conn, d pgx.TraceQueryEndData) {
	if d.Err == nil && ctx.Value(queuedRead{}) != nil {
		select {
		case ctx.Value(queuedRequest{}).(chan struct{}) <- struct{}{}:
		default:
		}
	}
}

func TestBrowserQueue(t *testing.T) {
	for _, action := range []string{"stop", "other-stop", "cancel", "end", "leave", "rejoin"} {
		t.Run(action, func(t *testing.T) {
			f := newBrowserFixture(t, queueTrace{})
			ctx := t.Context()
			target := f.create("queued")
			calls := repository.NewCallRepository(f.pool)
			must := func(err error) {
				t.Helper()
				if err != nil {
					t.Fatal(err)
				}
			}
			if action == "other-stop" {
				must(repository.NewChatroomRepository(f.pool).AddMember(ctx, target.ChatroomID, f.control.StartedBy, models.RoleMember))
				_, err := calls.AddParticipant(ctx, target.ID, f.control.StartedBy)
				must(err)
			}
			request := func(ctx context.Context, h http.Handler, c *models.Call, action string) int {
				return browserRequest(ctx, h, c, c.StartedBy, action).Code
			}
			check := func(got, want int) {
				t.Helper()
				if got != want {
					t.Fatalf("got HTTP %d, want %d", got, want)
				}
			}
			check(request(ctx, f.b, f.control, "start"), 201)

			// Hold the single launch slot on replica A in the media service, before
			// any pod exists. Replica B has a separate pool and independent admission.
			slow := make(chan int, 1)
			go func() { slow <- request(ctx, f.a, f.slow, "start") }()
			select {
			case <-f.held:
			case <-time.After(3 * time.Second):
				t.Fatal("first Start did not reach media service")
			}
			read := make(chan struct{}, 1)
			queued, cancel := context.WithCancel(context.WithValue(ctx, queuedRequest{}, read))
			defer cancel()
			started := make(chan int, 1)
			go func() { started <- request(queued, f.a, target, "start") }()
			select {
			case <-read:
			case code := <-started:
				t.Fatalf("second Start did not queue: %d", code)
			case <-time.After(3 * time.Second):
				t.Fatal("no queued membership read")
			}
			var code int
			now := time.Now()
			switch action {
			case "stop":
				check(request(ctx, f.b, target, "stop"), 200)
			case "cancel":
				cancel()
				select {
				case code = <-started:
				case <-time.After(time.Second):
					t.Fatal("canceled Start still waiting for admission")
				}
			case "other-stop":
				check(browserRequest(ctx, f.b, target, f.control.StartedBy, "stop").Code, 200)
			case "end":
				must(calls.EndCall(ctx, target.ID))
			case "leave", "rejoin":
				must(calls.RemoveParticipant(ctx, target.ID, target.StartedBy))
				if action == "rejoin" {
					_, err := calls.AddParticipant(ctx, target.ID, target.StartedBy)
					must(err)
				}
			}
			delay := time.Since(now)
			before := time.Now()
			control := browserRequest(ctx, f.a, f.control, f.control.StartedBy, "status")
			controlDelay := time.Since(before)
			check(control.Code, 200)
			if !strings.Contains(control.Body.String(), `"is_active":true`) {
				t.Fatal("control browser disappeared")
			}
			f.unblock()
			check(<-slow, 201)
			if action != "cancel" {
				code = <-started
			}
			t.Logf("%s completed in %s before release, control %s, queued Start HTTP %d", action, delay, controlDelay, code)
			if action == "other-stop" {
				check(code, 201)
				check(request(ctx, f.b, target, "stop"), 200)
				return
			}
			if action == "stop" || action == "rejoin" {
				check(code, 409)
			} else if code < 400 {
				t.Fatalf("stale launch accepted: %d", code)
			}
			creates := 0
			for _, a := range f.kube.Actions() {
				if a.Matches("create", "pods") {
					creates++
				}
			}
			if creates != 2 {
				t.Fatalf("expected only held and control workers, got %d", creates)
			}
			if action != "end" && action != "leave" {
				check(request(ctx, f.b, target, "start"), 201)
				check(request(ctx, f.a, target, "stop"), 200)
			}
		})
	}
}

type checkoutTrace struct{ queueTrace }
type checkoutSignal struct{}

func (checkoutTrace) TraceAcquireStart(ctx context.Context, _ *pgxpool.Pool, _ pgxpool.TraceAcquireStartData) context.Context {
	if started, ok := ctx.Value(checkoutSignal{}).(chan struct{}); ok {
		select {
		case started <- struct{}{}:
		default:
		}
	}
	return ctx
}
func (checkoutTrace) TraceAcquireEnd(context.Context, *pgxpool.Pool, pgxpool.TraceAcquireEndData) {}

// This is earlier than TestBrowserQueue. No PostgreSQL connection is
// available for the membership check when the owner's Start reaches A.
func TestBrowserFullPool(t *testing.T) {
	for _, mode := range []string{"legacy", "revision"} {
		t.Run(mode, func(t *testing.T) {
			ctx := t.Context()
			f := newBrowserFixture(t, checkoutTrace{})
			target := f.create("exhausted")
			revision := func() string {
				people, err := repository.NewCallRepository(f.pool).GetActiveParticipants(ctx, target.ID)
				if err != nil || len(people) != 1 || people[0].BrowserRevision == "" {
					t.Fatalf("missing participation revision: %v", err)
				}
				return people[0].BrowserRevision
			}
			start := func(ctx context.Context, version string) int {
				req := httptest.NewRequestWithContext(middleware.WithUserID(ctx, target.StartedBy.String()), "POST", "/"+target.ID.String()+"/start", nil)
				if version != "" {
					req.Header.Set("X-Browser-Revision", version)
				}
				w := httptest.NewRecorder()
				f.a.ServeHTTP(w, req)
				return w.Code
			}
			old := ""
			if mode == "revision" {
				old = revision()
			}
			a, err := f.small.Acquire(ctx)
			if err != nil {
				t.Fatal(err)
			}
			defer a.Release()
			b, err := f.small.Acquire(ctx)
			if err != nil {
				t.Fatal(err)
			}
			release := sync.OnceFunc(b.Release)
			defer release()
			acquire := make(chan struct{}, 1)
			done := make(chan int, 1)
			began := time.Now()
			go func() { done <- start(context.WithValue(ctx, checkoutSignal{}, acquire), old) }()
			var code int
			select {
			case <-acquire:
				if mode == "legacy" {
					t.Fatal("unversioned Start queued before preflight")
				}
			case code = <-done:
				if mode == "revision" {
					t.Fatalf("versioned Start skipped checkout: %d", code)
				}
			case <-time.After(time.Second):
				t.Fatal("no admission decision")
			}
			stop := browserRequest(ctx, f.b, target, target.StartedBy, "stop").Code
			if stop != 200 {
				t.Fatalf("Stop HTTP %d", stop)
			}
			stopped := time.Since(began)
			release()
			if code == 0 {
				code = <-done
			}
			t.Logf("%s confirmed Stop after %s, Start HTTP %d", mode, stopped, code)
			if code != 409 {
				t.Fatalf("stale Start HTTP %d", code)
			}
			for _, a := range f.kube.Actions() {
				if a.GetVerb() == "create" {
					t.Fatalf("stale Start created %s", a.GetResource().Resource)
				}
			}
			if code := start(ctx, revision()); code != 201 {
				t.Fatalf("fresh Start HTTP %d", code)
			}
		})
	}
}
