package main

import (
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"
)

func TestHealthProtocol(t *testing.T) {
	for _, tc := range []struct {
		owner, helper string
		want          bool
	}{
		{"owner", "helper", true}, {"old", "helper", false}, {"owner", "old", false}, {"", "helper", false}, {"owner", "", false},
	} {
		if matchesTopic("shiba.health.owner.helper", tc.owner, tc.helper) != tc.want {
			t.Fatalf("binding %+v", tc)
		}
	}
	for _, payload := range []string{"", "abcdefghijklmnop", "0123456789ABCDEF", "0123456789abcdef0", "0123456789abcde", "0123456789abcde\n", `{"type":"click"}`} {
		if validProbe([]byte(payload)) {
			t.Fatal("accepted invalid probe")
		}
	}
	nonce := []byte("0123456789abcdef")
	if !validProbe(nonce) {
		t.Fatal("valid probe rejected")
	}
	before := helperMillis()
	value, stamp, ok := strings.Cut(string(healthReply([16]byte(nonce))), ":")
	ms, err := strconv.ParseInt(stamp, 10, 64)
	if !ok || value != string(nonce) || err != nil || ms < before || ms > helperMillis() {
		t.Fatal("invalid health reply")
	}
}

func TestProbeWaitsForInputButReplyCannotBlockInput(t *testing.T) {
	q := newInputQueue()
	started, unblocked := make(chan struct{}), make(chan struct{})
	send, release, done := make(chan struct{}), make(chan struct{}), make(chan struct{})
	defer close(release)
	q.offer(0, func() {
		close(started)
		select {
		case <-unblocked:
		case <-t.Context().Done():
		}
	})
	q.probe(0, func() { close(send); <-release })
	q.probe(0, func() {})
	if len(q.pending) != 2 {
		t.Fatal("expected only one pending probe")
	}
	go q.run(t.Context(), func() {})
	select {
	case <-started:
	case <-time.After(time.Second):
		t.Fatal("consumer stalled")
	}
	select {
	case <-send:
		t.Fatal("answered before input consumer recovered")
	default:
	}
	close(unblocked)
	select {
	case <-send:
	case <-time.After(time.Second):
		t.Fatal("no response")
	}
	q.offer(0, func() { close(done) })
	select {
	case <-done:
	case <-time.After(time.Second):
		t.Fatal("reply blocked command")
	}
}

func TestStaleProbeAndOverflow(t *testing.T) {
	q := newInputQueue()
	replied := make(chan struct{}, 1)
	q.probe(0, func() { replied <- struct{}{} })
	q.reset()
	done := make(chan struct{})
	q.offer(q.generation.Load(), func() { close(done) })
	go q.run(t.Context(), func() {})
	select {
	case <-done:
	case <-time.After(time.Second):
		t.Fatal("consumer stalled")
	}
	if q.probing.Load() || len(replied) > 0 {
		t.Fatal("retained old probe")
	}
	full := newInputQueue()
	for range cap(full.pending) {
		full.offer(0, func() {})
	}
	full.probe(0, func() {})
	if full.generation.Load() != 0 || full.probing.Load() {
		t.Fatal("probe invalidated live input")
	}
	// Suppress a burst even after the prior attempt has finished.
	<-full.pending
	full.nextProbe = time.Now().Add(time.Minute)
	full.probe(0, func() {})
	if len(full.pending) == cap(full.pending) {
		t.Fatal("rate limit failed")
	}
}

func TestExpiredControlsNeverReachX(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("PATH", dir)
	out := filepath.Join(dir, "calls")
	t.Setenv("INPUT_TEST_LOG", out)
	if err := os.WriteFile(filepath.Join(dir, "xdotool"), []byte("#!/bin/sh\necho \"$@\" >> \"$INPUT_TEST_LOG\"\n"), 0700); err != nil {
		t.Fatal(err)
	}
	h := &InputHandler{masterIdentity: "owner", xdotool: NewXdotoolExecutor(":99"), heldButton: 1}
	stubKeys(t, h.xdotool, out)
	expired := []byte(fmt.Sprintf(`{"type":"click","expiresMs":%d,"seq":5,"data":{"btn":1}}`, helperMillis()))
	h.HandleInput("guest", expired)
	if h.heldButton != 1 {
		t.Fatal("guest released drag")
	}
	h.HandleInput("owner", expired)
	h.HandleInput("owner", expired)
	if h.heldButton != 0 || h.lastSeq != 0 {
		t.Fatal("expired controls changed sequence or left drag held")
	}
	if calls, err := os.ReadFile(out); err != nil || string(calls) != "mouseup 1\n" {
		t.Fatal("expected one safety release only", err)
	}
	h.HandleInput("owner", []byte(fmt.Sprintf(`{"type":"key_press","expiresMs":%d,"seq":1,"data":{"key":"Enter"}}`, helperMillis()+3000)))
	h.HandleInput("owner", []byte(`{"type":"key_press","seq":2,"data":{"key":"Enter"}}`))
	if h.lastSeq != 2 {
		t.Fatal("lost fresh or legacy input")
	}
	if calls, err := os.ReadFile(out); err != nil || strings.Count(string(calls), "Return") != 2 {
		t.Fatal("fresh and legacy controls not applied", err)
	}
}
