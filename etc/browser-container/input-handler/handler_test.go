package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestMouseMoveCoordinates(t *testing.T) {
	dir := t.TempDir()
	commands := filepath.Join(dir, "commands")
	t.Setenv("PATH", dir)
	t.Setenv("XDO_COMMANDS", commands)
	const xdotool = `#!/bin/sh
if [ "$1" = getdisplaygeometry ]; then
  printf '1920 1080\n'
else
  printf '%s\n' "$*" >> "$XDO_COMMANDS"
fi
`
	if err := os.WriteFile(filepath.Join(dir, "xdotool"), []byte(xdotool), 0700); err != nil {
		t.Fatal(err)
	}
	handler, err := NewInputHandler(":99", "master")
	if err != nil {
		t.Fatal(err)
	}
	handler.HandleInput("master", []byte(`{"type":"mouse_move","seq":1,"data":{"x":23,"y":46}}`))
	handler.HandleInput("master", []byte(`{"type":"mouse_move_normalized","data":{"x":0.5,"y":0.5}}`))
	handler.HandleInput("master", []byte(`{"type":"mouse_move_normalized","data":{"x":-0.1,"y":1.1}}`))
	handler.HandleInput("master", []byte(`{"type":"mouse_move_normalized","data":{"x":1,"y":0}}`))
	handler.HandleInput("master", []byte(`{"type":"mouse_move_normalized","data":{"x":0.5}}`))
	handler.HandleInput("viewer", []byte(`{"type":"mouse_move_normalized","data":{"x":0,"y":0}}`))
	handler.HandleInput("master", []byte(`{"type":"click_normalized","data":{"x":1,"y":1,"btn":3}}`))
	handler.HandleInput("master", []byte(`{"type":"key_press","data":{"key":"Enter"}}`))
	handler.HandleInput("master", []byte(`{"type":"key_press","data":{"key":"é"}}`))
	handler.HandleInput("master", []byte(`{"type":"key_press","data":{"key":"=","mod":["Control"]}}`))
	handler.HandleInput("master", []byte(`{"type":"scroll_normalized","data":{"x":0.5,"y":0.5,"dx":-40,"dy":80}}`))
	handler.HandleInput("master", []byte(`{"type":"scroll_normalized","data":{"x":0.5,"y":0.5,"dx":0.5,"dy":30.5}}`))
	handler.HandleInput("master", []byte(`{"type":"scroll_normalized","data":{"x":0.5,"y":0.5,"dx":-0.5,"dy":-1}}`))
	handler.HandleInput("master", []byte(`{"type":"scroll_normalized","data":{"x":1,"y":0,"dx":0,"dy":10.5}}`))

	handler.HandleInput("master", []byte(`{"type":"mouse_down_normalized","data":{"x":0,"y":0.5,"btn":1}}`))
	handler.HandleInput("master", []byte(`{"type":"mouse_move_normalized","data":{"x":0.5,"y":0.5}}`))
	handler.HandleInput("master", []byte(`{"type":"mouse_up_normalized","data":{"x":1,"y":0.5,"btn":1}}`))
	handler.releaseHeldButton()
	handler.HandleInput("master", []byte(`{"type":"mouse_down_normalized","data":{"x":0,"y":0,"btn":1}}`))
	handler.releaseHeldButton()

	got, err := os.ReadFile(commands)
	if err != nil {
		t.Fatal(err)
	}
	const want = "mousemove 23 46\nmousemove 960 540\nmousemove 0 1079\nmousemove 1919 0\n" +
		"mousemove 1919 1079 click 3\nkey Return\ntype --clearmodifiers -- é\nkey ctrl+equal\n" +
		"mousemove 960 540 click --repeat 2 --delay 0 5 click --repeat 1 --delay 0 6\n" +
		"mousemove 1919 0 click --repeat 1 --delay 0 5\n" +
		"mousemove 0 540 mousedown 1\nmousemove 960 540\nmousemove 1919 540 mouseup 1\n" +
		"mousemove 0 0 mousedown 1\nmouseup 1\n"
	if string(got) != want {
		t.Fatalf("xdotool commands = %q, want %q", got, want)
	}
}
