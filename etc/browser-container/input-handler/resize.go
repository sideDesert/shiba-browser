package main

import (
	"context"
	"encoding/json"
	"io"
	"log"
	"os/exec"
	"strconv"
	"time"
)

// HandleInput holds mu so pointer events see the new geometry only after X switches.
func (h *InputHandler) resize(data json.RawMessage) {
	var size struct{ Width, Height int }
	if json.Unmarshal(data, &size) != nil {
		return
	}
	w, height := size.Width, size.Height
	if w < 390 || height < 240 || w > 1920 || height > 1920 ||
		w%2 != 0 || height%2 != 0 || w*height > 1920*1080 ||
		(!h.resizeIncomplete && w == h.displayWidth && height == h.displayHeight) {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	args := []string{strconv.Itoa(w), strconv.Itoa(height)}
	cmd := exec.CommandContext(ctx, "resize-display", args...)
	// Let an in-flight XRandR child finish writing before measuring X,
	// but never wait indefinitely for a stalled descendant to close the pipe.
	cmd.Stderr = io.Discard
	cmd.WaitDelay = 400 * time.Millisecond
	resizeErr := cmd.Run()
	if resizeErr != nil {
		log.Printf("Resize failed: %v", resizeErr)
	}
	h.xdotool.checkTimeout(ctx)
	width, actualHeight, err := h.xdotool.DisplaySize()
	if err != nil {
		h.resizeIncomplete = true
		log.Printf("Could not read resized display: %v", err)
		return
	}
	h.displayWidth, h.displayHeight = width, actualHeight
	h.resizeIncomplete = false
	// X can finish switching modes just as the shell hits its deadline.
	// Repair only the window against the confirmed display, once.
	if resizeErr != nil && width == w && actualHeight == height {
		fit, cancelFit := context.WithTimeout(context.Background(), time.Second)
		defer cancelFit()
		if err := exec.CommandContext(fit, "resize-display", append(args, "--fit-only")...).Run(); err != nil {
			h.resizeIncomplete = true
			log.Printf("Could not fit browser window: %v", err)
		}
		h.xdotool.checkTimeout(fit)
	}
}
