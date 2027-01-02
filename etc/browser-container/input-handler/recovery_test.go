package main

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"testing"
	"time"

	lksdk "github.com/livekit/server-sdk-go/v2"
)

func TestStartupGrantRetryCutoff(t *testing.T) {
	now := time.Unix(1000, 0)
	grant := func(subject, room string, expiry int64) string {
		body := fmt.Sprintf(`{"exp":%d,"sub":"%s","video":{"room":"%s"}}`, expiry, subject, room)
		return "header." + base64.RawURLEncoding.EncodeToString([]byte(body)) + ".signature"
	}
	const subject = "input-browser-owner-instance"
	const publisher = "browser-owner-instance"
	for _, check := range []struct {
		name    string
		token   string
		allowed bool
	}{
		{"matching", grant(subject, "room", 1120), true},
		{"expired", grant(subject, "room", 999), false},
		{"near-expiry", grant(subject, "room", 1005), false},
		{"wrong room", grant(subject, "elsewhere", 1120), false},
		{"wrong worker", grant("input-browser-owner-replaced", "room", 1120), false},
		{"wrong role", grant(publisher, "room", 1120), false},
		{"missing", "", false},
		{"invalid", "header.?!!.signature", false},
		{"not JSON", "header.dGVzdA.signature", false},
	} {
		t.Run(check.name, func(t *testing.T) {
			if retryWindow(check.token, "owner", publisher, "room", now) != check.allowed {
				t.Fatal("wrong retry decision")
			}
			if retryWindow(check.token, "other", publisher, "room", now) {
				t.Fatal("accepted unrelated owner")
			}
		})
	}
}

func TestRetryOnlyTypedTransportFailures(t *testing.T) {
	for _, err := range []error{lksdk.ErrCannotDialSignal, lksdk.ErrCannotConnectSignal, lksdk.ErrConnectionTimeout} {
		if connectStatus(fmt.Errorf("wrapped: %w", err)) != transient {
			t.Errorf("transport failure %v", err)
		}
	}
	for _, err := range []error{errors.New("unauthorized"), errors.New("could not dial signal connection")} {
		if connectStatus(err) != denied {
			t.Errorf("unexpected grant reuse %v", err)
		}
	}
	if disconnectStatus(lksdk.Failed) != transient {
		t.Fatal("transport retries exhausted")
	}
	for _, reason := range []lksdk.DisconnectionReason{lksdk.LeaveRequested, lksdk.RejectedByUser, lksdk.UserUnavailable, ""} {
		if disconnectStatus(reason) != denied {
			t.Fatalf("must not resurrect on %q", reason)
		}
	}
}

func TestBlockedInputDropsBacklogAndAcceptsFreshCommand(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("PATH", dir)
	const command = `#!/bin/sh
if [ "$1" = mousemove ]; then exec /bin/sleep 30; fi
[ "$1" = key ] && [ "$2" = Return ]
`
	if err := os.WriteFile(filepath.Join(dir, "xdotool"), []byte(command), 0700); err != nil {
		t.Fatal(err)
	}
	q := newInputQueue()
	x := NewXdotoolExecutor(":99")
	stubKeys(t, x, filepath.Join(dir, "keys"))
	x.onTimeout = q.invalidate
	started, released := make(chan struct{}), make(chan struct{})
	results := make(chan error, 3)
	q.offer(0, func() { close(started); results <- x.MouseMove(42, 21) })
	go q.run(t.Context(), func() { close(released) })
	<-started
	q.offer(0, func() { results <- errors.New("stale command ran") })
	select {
	case <-released:
	case <-time.After(5 * time.Second):
		t.Fatal("blocked input did not invalidate queued controls")
	}
	if <-results == nil {
		t.Fatal("pointer command did not time out")
	}
	q.offer(q.generation.Load(), func() { results <- x.Key("Enter", nil) })
	select {
	case err := <-results:
		if err != nil {
			t.Fatal(err)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("fresh input was dropped")
	}
}

func TestInputOverflowReleasesDragAndDropsOldGeneration(t *testing.T) {
	q := newInputQueue()
	calls := make(chan string, cap(q.pending)+5)
	for i := 0; i <= cap(q.pending); i++ {
		q.offer(0, func() { calls <- "stale" })
	}
	go q.run(t.Context(), func() { calls <- "release" })
	select {
	case got := <-calls:
		if got != "release" {
			t.Fatalf("unexpected command after overflow: %s", got)
		}
	case <-time.After(time.Second):
		t.Fatal("drag not released")
	}
}

func TestInputPreservesOrderAndCancelsOnSessionChange(t *testing.T) {
	q := newInputQueue()
	calls := make(chan int, 4)
	q.offer(0, func() { calls <- 1 })
	q.offer(0, func() { calls <- 2; q.invalidate() })
	q.offer(0, func() { calls <- 3 })
	go q.run(t.Context(), func() { calls <- 4 })
	for _, want := range []int{1, 2, 4} {
		select {
		case got := <-calls:
			if got != want {
				t.Fatalf("got %d want %d", got, want)
			}
		case <-time.After(time.Second):
			t.Fatal("input queue stalled")
		}
	}
	q.offer(q.generation.Load(), func() { calls <- 5 })
	select {
	case got := <-calls:
		if got != 5 {
			t.Fatalf("stale command %d executed", got)
		}
	case <-time.After(time.Second):
		t.Fatal("fresh input lost")
	}
}

func TestInputTopicBindsBothSessions(t *testing.T) {
	for _, topic := range []string{"", editableFieldsTopic, "shiba.input.owner.helper"} {
		if !matchesTopic(topic, "owner", "helper") {
			t.Errorf("rejected %q", topic)
		}
	}
	for _, topic := range []string{"shiba.input.old.helper", "shiba.input.owner.old", "shiba.input.owner.helper.extra", "unrelated"} {
		if matchesTopic(topic, "owner", "helper") {
			t.Errorf("accepted %q", topic)
		}
	}
	if matchesTopic("", "", "helper") || matchesTopic("", "owner", "") {
		t.Fatal("accepted unknown session")
	}
}

func TestQueuedInputFromDepartedOwnerIsDropped(t *testing.T) {
	h := &InputHandler{masterIdentity: "owner"}
	h.handleInput("owner", []byte(`{"seq":1,"type":"key_press","data":{"key":"Enter"}}`), func() bool { return false })
	if h.lastSeq != 0 {
		t.Fatal("stale command changed controller state")
	}
}

func TestPointerReadinessFailsClosed(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("PATH", dir)
	if pointerReady(t.Context()) {
		t.Fatal("missing probe allowed recovery")
	}
	probe := filepath.Join(dir, "pointer-ready")
	if err := os.WriteFile(probe, []byte("#!/bin/sh\nexit \"$PROBE_RESULT\"\n"), 0700); err != nil {
		t.Fatal(err)
	}
	for _, status := range []string{"1", "2", "0"} {
		t.Setenv("PROBE_RESULT", status)
		if pointerReady(t.Context()) != (status == "0") {
			t.Fatalf("incorrect decision on probe status %s", status)
		}
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if pointerReady(ctx) {
		t.Fatal("cancellation must prevent a new connection")
	}
}

func TestIdleResetReleasesOldDragBeforeFreshDown(t *testing.T) {
	q := newInputQueue()
	calls := make(chan string, 6)
	go q.run(t.Context(), func() { calls <- "release" })
	q.reset()
	q.offer(q.generation.Load(), func() { calls <- "down" })
	q.offer(q.generation.Load(), func() { calls <- "move" })
	for _, want := range []string{"release", "down", "move"} {
		select {
		case got := <-calls:
			if got != want {
				t.Fatalf("got %s want %s", got, want)
			}
		case <-time.After(time.Second):
			t.Fatal("idle reset stalled")
		}
	}
}
