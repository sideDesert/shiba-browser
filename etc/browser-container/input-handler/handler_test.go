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

	got, err := os.ReadFile(commands)
	if err != nil {
		t.Fatal(err)
	}
	const want = "mousemove 23 46\nmousemove 960 540\nmousemove 0 1079\nmousemove 1919 0\n" +
		"mousemove 1919 1079 click 3\nkey Return\ntype --clearmodifiers -- é\nkey ctrl+equal\n" +
		"mousemove 960 540\nclick --repeat 2 5\nclick --repeat 1 6\n"
	if string(got) != want {
		t.Fatalf("xdotool commands = %q, want %q", got, want)
	}
}
