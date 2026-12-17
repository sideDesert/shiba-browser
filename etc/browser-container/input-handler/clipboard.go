package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log"
	"os"
	"os/exec"
	"strings"
	"time"
)

const maxClipboardPacketBytes = 15 * 1024
const clipboardTopic = "shiba.clipboard"
const clipboardTooLarge = "This text is too large to copy from the shared browser (15 KiB per transfer)."

var errClipboardTooLarge = errors.New("clipboard text exceeds the packet limit")

func (h *InputHandler) handleClipboard(eventType InputEventType, data json.RawMessage) *ClipboardMessage {
	var request ClipboardMessage
	if err := json.Unmarshal(data, &request); err != nil {
		return nil
	}
	ctx, cancel := context.WithTimeout(context.Background(), 750*time.Millisecond)
	defer cancel()

	if eventType == InputEventClipboardPaste {
		if request.Text == nil || *request.Text == "" {
			return nil
		}
		cmd := h.xdotool.clipboardCommand(ctx, "-in", "-target", "UTF8_STRING")
		cmd.Stdin = strings.NewReader(*request.Text)
		if err := cmd.Run(); err != nil {
			log.Printf("Could not set browser clipboard: %v", err)
			return nil
		}
		// xclip forks. Wait for its child to start serving the new selection.
		for {
			text, err := h.xdotool.readClipboard(ctx)
			if err == nil && text == *request.Text {
				break
			}
			select {
			case <-ctx.Done():
				log.Print("Browser clipboard did not become ready for paste")
				return nil
			case <-time.After(20 * time.Millisecond):
			}
		}
		if err := h.xdotool.Key("v", []string{"Control"}); err != nil {
			log.Printf("Could not paste into browser: %v", err)
		}
		return nil
	}

	if request.ID == "" || len(request.ID) > 64 {
		return nil
	}
	reply := &ClipboardMessage{ID: request.ID}
	text, err := h.xdotool.copyClipboard(ctx)
	if errors.Is(err, errClipboardTooLarge) {
		reply.Error = clipboardTooLarge
	} else if err != nil {
		reply.Error = "No new text was copied from the shared browser."
	} else {
		reply.Text = &text
	}
	return reply
}

func (x *XdotoolExecutor) clipboardCommand(ctx context.Context, args ...string) *exec.Cmd {
	cmd := exec.CommandContext(ctx, "xclip", append([]string{"-selection", "clipboard"}, args...)...)
	cmd.Env = append(os.Environ(), "DISPLAY="+x.display)
	return cmd
}

func (x *XdotoolExecutor) copyClipboard(ctx context.Context) (string, error) {
	// Watch for a new selection timestamp. The old payload can contain previously
	// pasted text, and Chromium can copy the same text twice in a row.
	before, _ := x.clipboardCommand(ctx, "-out", "-target", "TIMESTAMP").Output()
	if err := x.Key("c", []string{"Control"}); err != nil {
		return "", err
	}
	ticker := time.NewTicker(20 * time.Millisecond)
	defer ticker.Stop()
	for {
		after, err := x.clipboardCommand(ctx, "-out", "-target", "TIMESTAMP").Output()
		if err == nil && len(after) > 0 && !bytes.Equal(before, after) {
			text, err := x.readClipboard(ctx)
			if err == nil && len(text) == 0 {
				err = errors.New("clipboard selection is empty")
			}
			return text, err
		}
		select {
		case <-ctx.Done():
			return "", ctx.Err()
		case <-ticker.C:
		}
	}
}

func (x *XdotoolExecutor) readClipboard(ctx context.Context) (string, error) {
	cmd := x.clipboardCommand(ctx, "-out", "-target", "UTF8_STRING")
	output, err := cmd.StdoutPipe()
	if err != nil {
		return "", err
	}
	if err := cmd.Start(); err != nil {
		return "", err
	}
	text, err := io.ReadAll(io.LimitReader(output, maxClipboardPacketBytes+1))
	if len(text) > maxClipboardPacketBytes {
		_ = cmd.Process.Kill()
		err = errClipboardTooLarge
	}
	waitErr := cmd.Wait()
	if err != nil {
		return "", err
	}
	return string(text), waitErr
}
