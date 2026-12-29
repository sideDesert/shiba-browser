package main

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"strings"
	"time"
)

var keyMap = map[string]string{
	"Enter":      "Return",
	"Escape":     "Escape",
	"Backspace":  "BackSpace",
	"Tab":        "Tab",
	"ArrowUp":    "Up",
	"ArrowDown":  "Down",
	"ArrowLeft":  "Left",
	"ArrowRight": "Right",
	"Delete":     "Delete",
	"Home":       "Home",
	"End":        "End",
	"PageUp":     "Prior",
	"PageDown":   "Next",
	" ":          "space",
	"=":          "equal",
	"+":          "plus",
	"-":          "minus",
	"Control":    "ctrl",
	"Shift":      "shift",
	"Alt":        "alt",
	"Meta":       "super",
	"CapsLock":   "Caps_Lock",
	"F1":         "F1",
	"F2":         "F2",
	"F3":         "F3",
	"F4":         "F4",
	"F5":         "F5",
	"F6":         "F6",
	"F7":         "F7",
	"F8":         "F8",
	"F9":         "F9",
	"F10":        "F10",
	"F11":        "F11",
	"F12":        "F12",
}

type XdotoolExecutor struct {
	display               string
	mouseX, mouseY, width int
	possiblePopup         bool
	suppressUp            int
	ctrl, shift, alt      bool
	onTimeout             func()
}

func NewXdotoolExecutor(display string) *XdotoolExecutor {
	return &XdotoolExecutor{display: display}
}

func (x *XdotoolExecutor) command(ctx context.Context, args ...string) *exec.Cmd {
	cmd := exec.CommandContext(ctx, "xdotool", args...)
	cmd.Env = append(os.Environ(), fmt.Sprintf("DISPLAY=%s", x.display))
	return cmd
}

func (x *XdotoolExecutor) checkTimeout(ctx context.Context) {
	if ctx.Err() == context.DeadlineExceeded && x.onTimeout != nil {
		x.onTimeout()
	}
}

func (x *XdotoolExecutor) run(args ...string) error {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	defer x.checkTimeout(ctx)
	return x.command(ctx, args...).Run()
}

func (x *XdotoolExecutor) DisplaySize() (width, height int, err error) {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	defer x.checkTimeout(ctx)
	output, err := x.command(ctx, "getdisplaygeometry").Output()
	if err != nil {
		return 0, 0, err
	}
	if _, err := fmt.Sscan(string(output), &width, &height); err != nil || width < 1 || height < 1 {
		return 0, 0, fmt.Errorf("invalid X display dimensions: %q", output)
	}
	x.width = width
	return width, height, nil
}

func (x *XdotoolExecutor) MouseMove(xPos, yPos int) error {
	x.mouseX, x.mouseY = xPos, yPos
	return x.run("mousemove", fmt.Sprintf("%d", xPos), fmt.Sprintf("%d", yPos))
}

func (x *XdotoolExecutor) ButtonAt(xPos, yPos, button int, action string) error {
	x.mouseX, x.mouseY = xPos, yPos
	return x.button(button, action, "mousemove", fmt.Sprint(xPos), fmt.Sprint(yPos))
}

func (x *XdotoolExecutor) MouseDown(button int) error {
	return x.button(button, "mousedown")
}

func (x *XdotoolExecutor) MouseUp(button int) error {
	return x.button(button, "mouseup")
}

func (x *XdotoolExecutor) Click(button int) error {
	return x.button(button, "click")
}

func (x *XdotoolExecutor) DoubleClick(button int) error {
	if err := x.Click(button); err != nil {
		return err
	}
	return x.Click(button)
}

// ScrollAt moves the pointer and emits signed wheel notches in one invocation.
func (x *XdotoolExecutor) ScrollAt(xPos, yPos, notchesX, notchesY int) error {
	x.mouseX, x.mouseY = xPos, yPos
	args := []string{"mousemove", fmt.Sprint(xPos), fmt.Sprint(yPos)}
	args = appendWheelClicks(args, notchesY, "4", "5")
	args = appendWheelClicks(args, notchesX, "6", "7")
	return x.run(args...)
}

func appendWheelClicks(args []string, notches int, negativeButton, positiveButton string) []string {
	if notches == 0 {
		return args
	}
	button := positiveButton
	if notches < 0 {
		button = negativeButton
		notches = -notches
	}
	return append(args, "click", "--repeat", fmt.Sprint(notches), "--delay", "0", button)
}

func (x *XdotoolExecutor) KeyDown(key string, modifiers []string) error {
	return x.key("keydown", key, modifiers)
}

func (x *XdotoolExecutor) KeyUp(key string, modifiers []string) error {
	return x.key("keyup", key, modifiers)
}

func (x *XdotoolExecutor) Key(key string, modifiers []string) error {
	return x.key("key", key, modifiers)
}

func (x *XdotoolExecutor) key(command, key string, modifiers []string) error {
	keyStr := x.buildKeyString(key, modifiers)
	if command != "key" {
		switch x.buildKeyString(key, nil) {
		case "ctrl":
			x.ctrl = command == "keydown"
		case "shift":
			x.shift = command == "keydown"
		case "alt":
			x.alt = command == "keydown"
		}
	}
	if command != "keyup" {
		check := keyStr
		if x.ctrl {
			check = "ctrl+" + check
		}
		if x.shift {
			check = "shift+" + check
		}
		if x.alt {
			check = "alt+" + check
		}
		switch strings.ToLower(check) {
		case "ctrl+shift+a", "shift+ctrl+a":
			x.possiblePopup = true
		case "escape":
			x.possiblePopup = false
		}
		action := keyAction(check)
		if action == "quit" || !x.allowAction(action, -1, -1) {
			return nil
		}
		if action == "tab" || action == "window" {
			command = "key"
		}
	}
	return x.run(command, keyStr)
}

func (x *XdotoolExecutor) Type(text string) error {
	if !x.allowAction(keyAction(text), -1, -1) {
		return nil
	}
	return x.run("type", "--clearmodifiers", "--", text)
}

func (x *XdotoolExecutor) buildKeyString(key string, modifiers []string) string {
	mappedKey := key
	if mapped, ok := keyMap[key]; ok {
		mappedKey = mapped
	}

	var parts []string
	for _, mod := range modifiers {
		switch strings.ToLower(mod) {
		case "ctrl", "control":
			parts = append(parts, "ctrl")
		case "shift":
			parts = append(parts, "shift")
		case "alt":
			parts = append(parts, "alt")
		case "meta", "cmd", "command", "super":
			parts = append(parts, "super")
		}
	}

	parts = append(parts, mappedKey)
	return strings.Join(parts, "+")
}
