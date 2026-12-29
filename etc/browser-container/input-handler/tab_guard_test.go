package main

import (
	"net"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestGuardBeforeInput(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("XDG_RUNTIME_DIR", dir)
	t.Setenv("BROWSER_PID", "1")
	t.Setenv("PATH", dir)
	if err := os.WriteFile(filepath.Join(dir, "xdotool"), []byte("#!/bin/sh\nif [ \"$1\" = search ]; then exit 1; fi\necho \"$@\" >> \"$XDG_RUNTIME_DIR/log\"\n"), 0700); err != nil {
		t.Fatal(err)
	}
	socket, err := net.Listen("unixpacket", filepath.Join(dir, "tabs.sock"))
	if err != nil {
		t.Fatal(err)
	}
	defer socket.Close()
	requests := make(chan string, 10)
	go func() {
		for {
			c, err := socket.Accept()
			if err != nil {
				return
			}
			var data [64]byte
			n, _ := c.Read(data[:])
			requests <- string(data[:n])
			c.Write([]byte("0"))
			c.Close()
		}
	}()
	x := NewXdotoolExecutor(":99")
	x.Key("w", []string{"Control"})
	x.Key("F4", []string{"Control"})
	x.Key("w", []string{"Shift", "Control"})
	x.Key("q", []string{"Control"})
	x.ButtonAt(220, 20, 1, "mousedown")
	x.ButtonAt(201, 15, 1, "mouseup")
	x.ButtonAt(203, 19, 2, "click")
	x.Type("private")
	socket.Close()
	close(requests)
	var got []string
	for req := range requests {
		got = append(got, req)
	}
	if strings.Join(got, ",") != "tab -1 -1,tab -1 -1,window -1 -1,down-pointer 220 20,middle 203 19" {
		t.Fatal(got)
	}
	// Unavailable guard: preserve page interaction, never assume an extra tab.
	x.Key("w", []string{"Control"})
	x.ButtonAt(224, 21, 1, "click")
	x.ButtonAt(256, 20, 1, "click")
	x.ButtonAt(269, 20, 1, "click")
	x.ButtonAt(276, 20, 2, "click")
	x.ButtonAt(278, 20, 1, "click")
	x.ButtonAt(224, 478, 1, "click")
	x.Type("x")
	x.Key("Enter", nil)
	output, err := os.ReadFile(filepath.Join(dir, "log"))
	if err != nil || string(output) != "type --clearmodifiers -- private\nmousemove 278 20 click 1\nmousemove 224 478 click 1\ntype --clearmodifiers -- x\nkey Return\n" {
		t.Fatalf("dispatched %q: %v", output, err)
	}
}
