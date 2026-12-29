package handler_test

import (
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
	v1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/types"

	"shiba/internal/middleware"
	"shiba/internal/models"
	"shiba/internal/repository"
)

// An old tab's Stop reaches replica B only after replica A accepted a new
// launch. The call, owner, profile and pod name stay the same.
func TestStopBoundToBrowserAttempt(t *testing.T) {
	f := newBrowserFixture(t, nil)
	ctx := t.Context()
	target := f.create("restart")
	owner := target.StartedBy
	pods := f.kube.CoreV1().Pods("shiba-browser")
	pod := func() (types.UID, string) {
		t.Helper()
		p, err := pods.Get(ctx, "browser-"+owner.String(), metav1.GetOptions{})
		if err != nil {
			t.Fatal(err)
		}
		for _, env := range p.Spec.Containers[0].Env {
			if env.Name == "PARTICIPANT_IDENTITY" {
				suffix := strings.TrimPrefix(env.Value, p.Name+"-")
				if uuid.Validate(suffix) == nil {
					return p.UID, suffix
				}
			}
		}
		t.Fatal("missing publisher identity")
		return "", ""
	}
	launch := func() (types.UID, string) {
		t.Helper()
		res := browserRequest(ctx, f.a, target, owner, "start")
		if res.Code != 201 {
			t.Fatalf("start HTTP %d", res.Code)
		}
		uid, attempt := pod()
		var result struct {
			Container struct {
				Attempt string `json:"attempt_id"`
			} `json:"container"`
		}
		if err := json.Unmarshal(res.Body.Bytes(), &result); err != nil || result.Container.Attempt != attempt {
			t.Error("Start omitted its worker's attempt ID")
		}
		return uid, attempt
	}
	stop := func(expected int, code string, attempts ...string) {
		t.Helper()
		req := httptest.NewRequestWithContext(middleware.WithUserID(ctx, owner.String()), "POST", "/"+target.ID.String()+"/stop", nil)
		for _, attempt := range attempts {
			req.Header.Add("X-Browser-Attempt", attempt)
		}
		w := httptest.NewRecorder()
		f.b.ServeHTTP(w, req)
		if w.Code != expected || !strings.Contains(w.Body.String(), code) {
			t.Errorf("Stop HTTP %d, want %d %s", w.Code, expected, code)
		}
	}
	revision := func() string {
		t.Helper()
		p, err := repository.NewCallRepository(f.pool).GetActiveParticipants(ctx, target.ID)
		if err != nil || len(p) != 1 || p[0].BrowserRevision == "" {
			t.Fatal("missing owner revision", err)
		}
		return p[0].BrowserRevision
	}
	original, first := launch()
	stop(200, "", first)
	uid, second := launch()
	if first == second || uid == original || uid == "" {
		t.Fatal("expected a unique replacement")
	}
	before := revision()
	stop(409, "browser_changed", first)
	if got, attempt := pod(); got != uid || attempt != second {
		t.Fatal("stale Stop affected the replacement")
	}
	for _, bad := range [][]string{{""}, {"invalid"}, {second, first}} {
		stop(400, "invalid_browser_attempt", bad...)
	}
	if revision() != before {
		t.Fatal("rejected Stop invalidated the new owner's revision")
	}
	stop(200, "", second)
	if revision() == before {
		t.Fatal("confirmed Stop did not invalidate old starts")
	}
	after := revision()
	stop(409, "browser_changed", second)
	if revision() != after {
		t.Fatal("duplicate targeted Stop canceled a new queued launch")
	}

	// A terminal worker can be replaced even without a successful Stop,
	// so the participation revision alone cannot identify a restart.
	_, crashed := launch()
	failed, err := pods.Get(ctx, "browser-"+owner.String(), metav1.GetOptions{})
	if err != nil {
		t.Fatal(err)
	}
	failed.Status.Phase = v1.PodFailed
	if _, err := pods.UpdateStatus(ctx, failed, metav1.UpdateOptions{}); err != nil {
		t.Fatal(err)
	}
	_, fresh := launch()
	stop(409, "browser_changed", crashed)
	if _, current := pod(); current != fresh || revision() != after {
		t.Fatal("late Stop affected the new worker after a crash")
	}
	stop(200, "", fresh)
	creates := 0
	for _, a := range f.kube.Actions() {
		if a.Matches("create", "persistentvolumeclaims") {
			creates++
		}
		if a.Matches("delete", "persistentvolumeclaims") {
			t.Fatal("deleted a profile")
		}
	}
	if creates != 1 {
		t.Fatalf("profile creations %d, want one", creates)
	}
}

// Knowing a publisher's identity is not permission to stop it.
func TestStopAttemptRequiresOwnerAndCall(t *testing.T) {
	f := newBrowserFixture(t, nil)
	ctx := t.Context()
	target := f.create("target")
	owner, peer := target.StartedBy, f.control.StartedBy
	rooms := repository.NewChatroomRepository(f.pool)
	calls := repository.NewCallRepository(f.pool)
	add := func(room, call, user uuid.UUID) {
		t.Helper()
		if err := rooms.AddMember(ctx, room, user, models.RoleMember); err != nil {
			t.Fatal(err)
		}
		if _, err := calls.AddParticipant(ctx, call, user); err != nil {
			t.Fatal(err)
		}
	}
	add(target.ChatroomID, target.ID, peer)
	add(f.control.ChatroomID, f.control.ID, owner)
	if browserRequest(ctx, f.a, target, owner, "start").Code != 201 || browserRequest(ctx, f.a, f.control, peer, "start").Code != 201 {
		t.Fatal("could not start independent workers")
	}
	var active struct {
		Container struct {
			Attempt string `json:"attempt_id"`
		} `json:"container"`
	}
	status := browserRequest(ctx, f.b, target, owner, "status")
	if err := json.Unmarshal(status.Body.Bytes(), &active); err != nil || active.Container.Attempt == "" {
		t.Fatal("missing attempt in status")
	}
	for _, tc := range []struct {
		call, user uuid.UUID
		code       int
	}{
		{target.ID, peer, 403},
		{f.control.ID, owner, 403},
		{f.control.ID, peer, 409},
	} {
		req := httptest.NewRequestWithContext(middleware.WithUserID(ctx, tc.user.String()), "POST", "/"+tc.call.String()+"/stop", nil)
		req.Header.Set("X-Browser-Attempt", active.Container.Attempt)
		w := httptest.NewRecorder()
		f.b.ServeHTTP(w, req)
		if w.Code != tc.code {
			t.Errorf("wrong worker Stop returned %d, want %d", w.Code, tc.code)
		}
	}
	for _, a := range f.kube.Actions() {
		if a.GetVerb() == "delete" {
			t.Fatal("unrelated request issued a deletion")
		}
	}
}
