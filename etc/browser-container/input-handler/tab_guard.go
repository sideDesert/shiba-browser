package main

import (
	"context"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// Commands are serialized with xdotool by the input queue. Only a category
// and optional screen coordinates cross the private socket, never typed text.
func (exec *XdotoolExecutor) allowAction(action string, x, y int) bool {
	if action == "" || os.Getenv("BROWSER_PID") == "" || os.Getenv("XDG_RUNTIME_DIR") == "" {
		return true
	}
	if answer := askGuard(action, x, y); answer != 0 {
		return answer == '1'
	}
	// On a bridge failure, preserve ordinary page input, block explicit
	// close shortcuts and cover the shifted × in Chrome 159. Middle
	// clicks can close anywhere on the tab, including its right edge.
	end := 270
	if strings.HasSuffix(action, "middle") {
		end = 284
	}
	if action == "tab" || action == "window" || y >= 0 && y < 42 && x < end {
		return false
	}
	// X11 gives native Chrome menus their own untitled windows. If the
	// item cannot be identified, dismiss the menu instead of activating it.
	ctx, cancel := context.WithTimeout(context.Background(), 150*time.Millisecond)
	defer cancel()
	// Tab Search is drawn inside the main window. Dismiss it if a
	// toolbar click or shortcut may have opened it and the bridge is down.
	title, err := exec.command(ctx, "search", "--onlyvisible", "--all", "--pid", os.Getenv("BROWSER_PID"), "--limit", "1", "--name", "^$", "getwindowname", "%@").Output()
	if exec.possiblePopup || (err == nil && string(title) == "\n") {
		exec.possiblePopup = false
		exec.sendKey('k', "Escape")
		return false
	}
	return true
}

func askGuard(action string, x, y int) byte {
	const limit = 200 * time.Millisecond
	path := filepath.Join(os.Getenv("XDG_RUNTIME_DIR"), "tabs.sock")
	conn, err := net.DialTimeout("unixpacket", path, limit)
	if err != nil {
		return 0
	}
	defer conn.Close()
	conn.SetDeadline(time.Now().Add(limit))
	if _, err = fmt.Fprintf(conn, "%s %d %d", action, x, y); err != nil {
		return 0
	}
	var answer [1]byte
	_, err = conn.Read(answer[:])
	if err != nil {
		return 0
	}
	return answer[0]
}

func keyAction(key string) string {
	key = strings.ToLower(key)
	switch {
	case strings.Contains(key, "ctrl+") && strings.HasSuffix(key, "+q"):
		return "quit"
	case strings.Contains(key, "ctrl+") && (strings.HasSuffix(key, "+w") || strings.HasSuffix(key, "+f4")):
		if strings.Contains(key, "shift+") {
			return "window"
		}
		return "tab"
	case strings.Contains(key, "alt+") && strings.HasSuffix(key, "+f4"):
		return "window"
	case key == "return" || key == "space" || key == " " || key == "delete":
		return "activate"
	case key == "x":
		return "exit"
	case key == "c":
		return "close"
	}
	return ""
}

func (x *XdotoolExecutor) button(button int, action string, args ...string) error {
	if action == "mouseup" && x.suppressUp == button {
		x.suppressUp = 0
		return nil
	}
	if action == "mousedown" {
		x.suppressUp = 0
	}
	kind := "pointer"
	if button == 2 {
		kind = "middle"
	}
	if action == "mousedown" {
		kind = "down-" + kind
	}
	if !x.allowAction(kind, x.mouseX, x.mouseY) {
		if action == "mousedown" {
			x.suppressUp = button
		}
		if action == "mouseup" {
			// A context menu also accepts press-drag-release. Cancel its selection
			// before releasing the physical button, including on disconnect.
			// Keep both actions in one pointer command even if xkeys is down.
			return x.run("key", "Escape", "mouseup", fmt.Sprint(button))
		}
		return nil
	}
	if action != "mousedown" {
		x.possiblePopup = x.mouseY >= 42 && x.mouseY < 86 && x.mouseX > x.width-220
	}
	return x.run(append(args, action, fmt.Sprint(button))...)
}
