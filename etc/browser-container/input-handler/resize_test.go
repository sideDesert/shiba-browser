package main

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

// Exercise the shipped shell, including a real deadline while X has already
// changed orientation. The old mode still exists when the viewer turns back.
func TestInterruptedDisplaySwitch(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("PATH", dir)
	t.Setenv("X_STATE", dir)
	t.Setenv("BROWSER_PID", "42")
	script, err := os.ReadFile("../resize-display")
	if err != nil {
		t.Fatal(err)
	}
	for name, content := range map[string]string{
		"resize-display": string(script),
		"xclip":          "#!/bin/sh\necho clipboard >> \"$X_STATE/events\"\nexit 1\n",
		"xrandr": `#!/bin/bash
set -eu
cd "$X_STATE"
case "$1" in
    --current)
        if [[ -e switched ]]; then
            echo '   shiba-1080x1920 60.00*'
            echo '   shiba-1920x1080 60.00'
        else
            echo '   shiba-1920x1080 60.00*'
        fi ;;
    --newmode)
        if [[ "$2" == shiba-1920x1080 ]]; then echo BadName >> events; exit 1; fi ;;
    --output)
        echo "switch $4" >> events
        if [[ "$4" == shiba-1080x1920 ]]; then
            : > switched
            exec /bin/sleep 2.1
        fi
        : > restored ;;
    --delmode) echo "retire $3" >> events ;;
esac
`,
		"xdotool": `#!/bin/bash
set -eu
cd "$X_STATE"
case "$1" in
    search) echo 7 ;;
    getdisplaygeometry)
        if [[ -e switched && ! -e restored ]]; then echo 1080 1920; else echo 1920 1080; fi ;;
    getwindowgeometry) printf 'WINDOW=7\nX=0\nY=0\nWIDTH=1920\nHEIGHT=1080\nSCREEN=0\n' ;;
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
	const want = "switch shiba-1080x1920\nwindowmove 7 0 0 windowsize 7 1080 1920\n" +
		"mousemove 1079 1919 click 1\nswitch shiba-1920x1080\n" +
		"windowmove 7 0 0 windowsize 7 1920 1080\nretire shiba-1080x1920\n"
	if got, err := os.ReadFile(filepath.Join(dir, "events")); err != nil || string(got) != want {
		t.Fatalf("commands: %s %v", got, err)
	}
}
