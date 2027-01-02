package main

import (
	"os"
	"strings"
	"testing"
	"time"
)

func TestConsecutiveHover(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("PATH", dir)
	t.Setenv("LOG", dir+"/log")
	if err := os.WriteFile(dir+"/xdotool", []byte("#!/bin/bash\necho \"$*\" >> \"$LOG\"\n"), 0700); err != nil {
		t.Fatal(err)
	}
	h := &InputHandler{masterIdentity: "master", xdotool: NewXdotoolExecutor(":99"), displayWidth: 101, displayHeight: 101}
	stubKeys(t, h.xdotool, dir+"/log")
	q := newInputQueue()
	var marks []string
	offer := func(tag, name, event string) {
		data := []byte(event)
		apply := func() {
			marks = append(marks, name)
			h.HandleInput("master", data)
		}
		if tag == "" {
			q.offer(0, apply)
			return
		}
		q.enqueue(queuedInput{binding: tag, apply: apply, hover: func() bool { return h.isHover(data) }})
	}
	move := func(tag, x string) {
		offer(tag, x, `{"type":"mouse_move_normalized","data":{"x":0.`+x+`,"y":0.5},"expiresMs":500000}`)
	}
	move("sid", "11")
	move("sid", "12")
	move("sid", "13")
	offer("sid", "down", `{"type":"mouse_down_normalized","data":{"x":0.3,"y":0.5,"btn":1},"expiresMs":500000}`)
	move("sid", "21")
	move("sid", "22")
	move("sid", "23")
	offer("sid", "up", `{"type":"mouse_up_normalized","data":{"x":0.4,"y":0.5,"btn":1},"expiresMs":500000}`)
	move("sid", "31")
	move("sid", "32")
	offer("sid", "key", `{"type":"key_press","data":{"key":"a"}}`)
	move("sid", "41")
	move("other", "42")
	move("other", "43")
	move("", "51")
	move("", "52")
	move("sid", "61")
	offer("sid", "expired", `{"type":"mouse_move_normalized","data":{"x":0.62,"y":0.5},"expiresMs":-1}`)
	move("sid", "71")
	move("sid", "72")
	q.probe(0, func() {})
	move("sid", "73")
	move("sid", "74")
	done := make(chan struct{})
	q.offer(0, func() { close(done) })
	go q.run(t.Context(), h.releaseHeldButton)
	select {
	case <-done:
	case <-time.After(4 * time.Second):
		t.Fatal("stalled")
	}
	if got := strings.Join(marks, ","); got != "13,down,21,22,23,up,32,key,41,43,51,52,61,expired,72,74" {
		t.Fatal(got)
	}
	raw, err := os.ReadFile(dir + "/log")
	if err != nil || !strings.Contains(string(raw), "mousemove 30 50 mousedown 1\nmousemove 21 50\nmousemove 22 50\nmousemove 23 50\nmousemove 40 50 mouseup 1\n") {
		t.Fatal(err, string(raw))
	}
}

func TestHoverRejectsUnqualifiedMotion(t *testing.T) {
	h := &InputHandler{}
	for _, packet := range []string{
		`{"type":"mouse_move_normalized","data":{"x":0.2,"y":0.3}}`,
		`{"type":"mouse_move_normalized","seq":1,"data":{"x":0.2,"y":0.3},"expiresMs":500000}`,
		`{"type":"mouse_move","data":{"x":20,"y":30},"expiresMs":500000}`,
		`{"type":"mouse_move_normalized","data":{"x":0.2,"y":0.3,"btn":1},"expiresMs":500000}`,
		`{"type":"mouse_move_normalized","data":{"x":0.2},"expiresMs":500000}`,
		`{"type":"scroll_normalized","data":{"x":0.2,"y":0.3,"dx":1},"expiresMs":500000}`,
		`{"type":"mouse_move_normalized","data":`,
	} {
		if h.isHover([]byte(packet)) {
			t.Errorf("accepted %s", packet)
		}
	}
}

func TestHoverSnapshotStopsAtNewGeneration(t *testing.T) {
	q := newInputQueue()
	first := queuedInput{generation: 0, hover: func() bool { return true }}
	q.enqueue(queuedInput{generation: 1, hover: func() bool { return true }})
	got, next := q.latest(first)
	if got.generation != 0 || next == nil || next.generation != 1 {
		t.Fatal("merged across reset")
	}
}
