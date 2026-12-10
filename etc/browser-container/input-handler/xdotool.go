package main

import (
	"fmt"
	"os"
	"os/exec"
	"strings"
)

// keyMap maps web key names to xdotool key names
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

// XdotoolExecutor wraps xdotool commands
type XdotoolExecutor struct {
	display string
}

// NewXdotoolExecutor creates a new xdotool executor
func NewXdotoolExecutor(display string) *XdotoolExecutor {
	return &XdotoolExecutor{display: display}
}

func (x *XdotoolExecutor) command(args ...string) *exec.Cmd {
	cmd := exec.Command("xdotool", args...)
	cmd.Env = append(os.Environ(), fmt.Sprintf("DISPLAY=%s", x.display))
	return cmd
}

func (x *XdotoolExecutor) run(args ...string) error {
	return x.command(args...).Run()
}

func (x *XdotoolExecutor) DisplaySize() (width, height int, err error) {
	output, err := x.command("getdisplaygeometry").Output()
	if err != nil {
		return 0, 0, err
	}
	if _, err := fmt.Sscan(string(output), &width, &height); err != nil || width < 1 || height < 1 {
		return 0, 0, fmt.Errorf("invalid X display dimensions: %q", output)
	}
	return width, height, nil
}

// MouseMove moves the mouse to absolute coordinates
func (x *XdotoolExecutor) MouseMove(xPos, yPos int) error {
	return x.run("mousemove", fmt.Sprintf("%d", xPos), fmt.Sprintf("%d", yPos))
}

func (x *XdotoolExecutor) ClickAt(xPos, yPos, button int) error {
	return x.run("mousemove", fmt.Sprintf("%d", xPos), fmt.Sprintf("%d", yPos), "click", fmt.Sprintf("%d", button))
}

// MouseDown presses a mouse button
func (x *XdotoolExecutor) MouseDown(button int) error {
	return x.run("mousedown", fmt.Sprintf("%d", button))
}

// MouseUp releases a mouse button
func (x *XdotoolExecutor) MouseUp(button int) error {
	return x.run("mouseup", fmt.Sprintf("%d", button))
}

// Click performs a mouse click
func (x *XdotoolExecutor) Click(button int) error {
	return x.run("click", fmt.Sprintf("%d", button))
}

// DoubleClick performs a double click
func (x *XdotoolExecutor) DoubleClick(button int) error {
	return x.run("click", "--repeat", "2", "--delay", "50", fmt.Sprintf("%d", button))
}

// Scroll performs mouse wheel scrolling
// xdotool: button 4 = scroll up, button 5 = scroll down
// button 6 = scroll left, button 7 = scroll right
func (x *XdotoolExecutor) Scroll(deltaX, deltaY int) error {
	// Vertical scrolling
	if deltaY != 0 {
		button := 5 // scroll down (positive deltaY)
		if deltaY < 0 {
			button = 4 // scroll up (negative deltaY)
			deltaY = -max(deltaY, -400)
		}
		// Normalize delta to clicks (typical scroll delta is ~100-120)
		clicks := deltaY / 40
		if clicks < 1 {
			clicks = 1
		}
		if clicks > 10 {
			clicks = 10 // cap to prevent excessive scrolling
		}
		if err := x.run("click", "--repeat", fmt.Sprintf("%d", clicks), fmt.Sprintf("%d", button)); err != nil {
			return err
		}
	}

	// Horizontal scrolling
	if deltaX != 0 {
		button := 7 // scroll right (positive deltaX)
		if deltaX < 0 {
			button = 6 // scroll left (negative deltaX)
			deltaX = -max(deltaX, -400)
		}
		clicks := deltaX / 40
		if clicks < 1 {
			clicks = 1
		}
		if clicks > 10 {
			clicks = 10
		}
		if err := x.run("click", "--repeat", fmt.Sprintf("%d", clicks), fmt.Sprintf("%d", button)); err != nil {
			return err
		}
	}

	return nil
}

// KeyDown presses a key
func (x *XdotoolExecutor) KeyDown(key string, modifiers []string) error {
	keyStr := x.buildKeyString(key, modifiers)
	return x.run("keydown", keyStr)
}

// KeyUp releases a key
func (x *XdotoolExecutor) KeyUp(key string, modifiers []string) error {
	keyStr := x.buildKeyString(key, modifiers)
	return x.run("keyup", keyStr)
}

// Key presses and releases a key (with optional modifiers)
func (x *XdotoolExecutor) Key(key string, modifiers []string) error {
	keyStr := x.buildKeyString(key, modifiers)
	return x.run("key", keyStr)
}

// Type types text directly (for printable characters)
func (x *XdotoolExecutor) Type(text string) error {
	return x.run("type", "--clearmodifiers", "--", text)
}

// buildKeyString creates an xdotool key string with modifiers
func (x *XdotoolExecutor) buildKeyString(key string, modifiers []string) string {
	// Map key name if needed
	mappedKey := key
	if mapped, ok := keyMap[key]; ok {
		mappedKey = mapped
	}

	// Build modifier prefix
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
