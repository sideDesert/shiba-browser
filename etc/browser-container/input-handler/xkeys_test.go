package main

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// Run the test binary as the helper so these tests need neither an X server
// nor a native build. The image smoke test exercises real libxdo events.
func TestMain(m *testing.M) {
	if filepath.Base(os.Args[0]) != "xkeys" {
		os.Exit(m.Run())
	}
	log, err := os.OpenFile(filepath.Join(os.Getenv("HOME"), "key-log"), os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0600)
	if err != nil || len(os.Args) != 1 || os.Getenv("DISPLAY") != ":99" {
		os.Exit(2)
	}
	defer log.Close()
	var buf [300]byte
	for {
		n, err := os.Stdin.Read(buf[:])
		if err != nil {
			return
		}
		request := string(buf[:n])
		if request != "r" {
			fmt.Fprintln(log, request)
		}
		switch request {
		case "kF10":
			os.Exit(5) // accepted, then lost the ack
		case "kF11":
			time.Sleep(30 * time.Second)
		case "kF12":
			os.Stdout.WriteString("0")
		default:
			os.Stdout.WriteString("1")
		}
	}
}

func stubKeys(t *testing.T, x *XdotoolExecutor, log string) {
	t.Helper()
	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	dir := filepath.Dir(log)
	t.Setenv("HOME", dir)
	if err = os.Symlink(exe, filepath.Join(dir, "xkeys")); err != nil {
		t.Fatal(err)
	}
	if err = os.Symlink(log, filepath.Join(dir, "key-log")); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(x.closeKeys)
}

func TestKeyboardProcess(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("PATH", dir)
	log := filepath.Join(dir, "keys")
	q := newInputQueue()
	x := NewXdotoolExecutor(":99")
	x.onTimeout = q.reset
	stubKeys(t, x, log)
	if x.Key("q", []string{"Control"}) != nil || x.keys != nil {
		t.Fatal("denied chord launched helper")
	}
	if x.Type("a\x00b") == nil || x.Key(strings.Repeat("a", 257), nil) == nil || x.keys != nil {
		t.Fatal("invalid request reached helper")
	}
	if err := x.KeyDown("Shift", nil); err != nil {
		t.Fatal(err)
	}
	first := x.keys
	if x.Type("é") != nil || x.KeyUp("Shift", nil) != nil || x.Key("F12", nil) == nil || x.Key("Enter", nil) != nil || x.keys != first || q.generation.Load() != 0 {
		t.Fatal("keyboard reordered or restarted")
	}
	for i, key := range []string{"F10", "F11"} {
		old := x.keys
		if x.Key(key, nil) == nil || q.generation.Load() != uint64(i+1) || old.cmd.ProcessState == nil {
			t.Fatal("failed delivery did not retire the process and pending input")
		}
		x.resetKeys()
		if x.keys == nil || x.keys == old || x.Type("a") != nil {
			t.Fatal("fresh key rejected")
		}
	}
	last := x.keys
	x.closeKeys()
	if x.keys != nil || last.cmd.ProcessState == nil {
		t.Fatal("process not reaped")
	}
	got, err := os.ReadFile(log)
	if err != nil || string(got) != "dshift\nté\nushift\nkF12\nkReturn\nkF10\nta\nkF11\nta\n" {
		t.Fatal("key lost or replayed", err)
	}
}

func TestKeyboardIdleExit(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("PATH", dir)
	q := newInputQueue()
	x := NewXdotoolExecutor(":99")
	x.onTimeout = q.reset
	stubKeys(t, x, filepath.Join(dir, "keys"))
	h := &InputHandler{xdotool: x}
	if err := x.KeyDown("Control", nil); err != nil {
		t.Fatal(err)
	}
	old := x.keys
	if !x.ctrl || old.cmd.Process.Kill() != nil {
		t.Fatal("expected idle key-down")
	}
	select {
	case <-q.pending:
		h.releaseHeldButton()
	case <-time.After(3 * time.Second):
		t.Fatal("idle failure did not wake the queue")
	}
	if x.ctrl || x.keys == nil || x.keys == old || x.Key("a", nil) != nil {
		t.Fatal("lost fresh input or kept a stale modifier")
	}
	h.close()
	if x.keys != nil || q.generation.Load() != 1 {
		t.Fatal("shutdown restarted helper")
	}
}
