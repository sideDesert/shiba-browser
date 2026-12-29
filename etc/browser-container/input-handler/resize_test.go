package main

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

// Exercise the queue and a real deadline after X has changed orientation.
// tests/test_resize_display.py exercises mode management on a real X server.
func TestInterruptedDisplaySwitch(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("PATH", dir)
	t.Setenv("X_STATE", dir)
	t.Setenv("XDG_RUNTIME_DIR", dir)
	t.Setenv("BROWSER_PID", "42")
	for name, content := range map[string]string{
		"xclip": "#!/bin/sh\necho clipboard >> \"$X_STATE/events\"\nexit 1\n",
		"resize-display": `#!/bin/sh
set -eu
cd "$X_STATE"
echo "$*" >> events
case "$*" in
    "1080 1920") : > switched; exec /bin/sleep 2.1 ;;
    "1080 1920 --fit-only") test -e switched ;;
    "1920 1080") : > restored ;;
    *) exit 1 ;;
esac
`,
		"xdotool": `#!/bin/bash
set -eu
cd "$X_STATE"
case "$1" in
    search) exit 1 ;;
    getdisplaygeometry)
        if [[ -e switched && ! -e restored ]]; then echo 1080 1920; else echo 1920 1080; fi ;;
    *) echo "$*" >> events ;;
esac
`,
	} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(content), 0700); err != nil {
			t.Fatal(err)
		}
	}
	handler, err := NewInputHandler(":99", "host")
	if err != nil {
		t.Fatal(err)
	}
	q := newInputQueue()
	handler.xdotool.onTimeout = q.invalidate
	released := make(chan struct{}, 1)
	q.offer(0, func() {
		handler.HandleInput("host", []byte(`{"type":"resize","data":{"width":1080,"height":1920}}`))
	})
	click := []byte(`{"type":"click_normalized","data":{"x":1,"y":1,"btn":1}}`)
	q.offer(0, func() { handler.HandleInput("host", click) })
	q.offer(0, func() {
		handler.HandleInput("host", []byte(`{"type":"clipboard_paste","data":{"text":"test"}}`))
	})
	go q.run(t.Context(), func() { released <- struct{}{} })
	select {
	case <-released:
	case <-time.After(6 * time.Second):
		t.Fatal("resize timeout did not drop queued input")
	}
	done := make(chan struct{})
	q.offer(q.generation.Load(), func() {
		handler.HandleInput("host", click)
		handler.HandleInput("host", []byte(`{"type":"resize","data":{"width":1920,"height":1080}}`))
		close(done)
	})
	select {
	case <-done:
	case <-time.After(4 * time.Second):
		t.Fatal("fresh input did not complete")
	}
	const want = "1080 1920\n1080 1920 --fit-only\nmousemove 1079 1919 click 1\n1920 1080\n"
	if got, err := os.ReadFile(filepath.Join(dir, "events")); err != nil || string(got) != want {
		t.Fatalf("commands: %s %v", got, err)
	}
}
