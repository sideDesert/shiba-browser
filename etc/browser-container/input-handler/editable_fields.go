package main

import (
	"context"
	"encoding/json"
	"os/exec"
	"time"

	lksdk "github.com/livekit/server-sdk-go/v2"
)

const editableFieldsTopic = "shiba.editable-fields"

func (h *InputHandler) publishEditableFields(ctx context.Context, room *lksdk.Room, requests <-chan func() bool) {
	var nextSample time.Time
	for {
		select {
		case <-ctx.Done():
			return
		case current := <-requests:
			if time.Now().Before(nextSample) {
				continue
			}
			nextSample = time.Now().Add(400 * time.Millisecond)
			payload := h.editableFields(ctx)
			if !current() {
				continue
			}
			_ = room.LocalParticipant.PublishDataPacket(lksdk.UserData(payload),
				lksdk.WithDataPublishTopic(editableFieldsTopic),
				lksdk.WithDataPublishReliable(true),
				lksdk.WithDataPublishDestination([]string{h.masterIdentity}),
			)
		}
	}
}

func (h *InputHandler) editableFields(ctx context.Context) []byte {
	ctx, cancel := context.WithTimeout(ctx, 400*time.Millisecond)
	defer cancel()
	h.mu.Lock()
	width, height := h.displayWidth, h.displayHeight
	h.mu.Unlock()
	var fields [][4]int
	if output, err := exec.CommandContext(ctx, "/usr/bin/python3", "/usr/local/lib/shiba/editable-fields.py").Output(); err == nil {
		_ = json.Unmarshal(output, &fields)
	}
	if fields == nil {
		fields = make([][4]int, 0)
	}
	payload, _ := json.Marshal(struct {
		Width  int      `json:"width"`
		Height int      `json:"height"`
		Fields [][4]int `json:"fields"`
	}{width, height, fields})
	return payload
}
