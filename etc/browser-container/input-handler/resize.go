package main

import (
	"context"
	"encoding/json"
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
		(w == h.displayWidth && height == h.displayHeight) {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, "resize-display", strconv.Itoa(w), strconv.Itoa(height))
	if output, err := cmd.CombinedOutput(); err != nil {
		log.Printf("Resize failed: %v: %s", err, output)
	}
	h.xdotool.checkTimeout(ctx)
	width, actualHeight, err := h.xdotool.DisplaySize()
	if err != nil {
		log.Printf("Could not read resized display: %v", err)
		return
	}
	h.displayWidth, h.displayHeight = width, actualHeight
}
