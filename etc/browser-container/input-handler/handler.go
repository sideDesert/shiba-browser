package main

import (
	"encoding/json"
	"log"
	"math"
	"sync"
	"unicode/utf8"
)

type InputHandler struct {
	xdotool          *XdotoolExecutor
	displayWidth     int
	displayHeight    int
	resizeIncomplete bool
	masterIdentity   string
	lastSeq          uint32
	heldButton       int
	scrollRemainderX float64
	scrollRemainderY float64
	mu               sync.Mutex
}

func NewInputHandler(display, masterIdentity string) (*InputHandler, error) {
	xdotool := NewXdotoolExecutor(display)
	width, height, err := xdotool.DisplaySize()
	if err != nil {
		return nil, err
	}
	return &InputHandler{
		xdotool:        xdotool,
		displayWidth:   width,
		displayHeight:  height,
		masterIdentity: masterIdentity,
	}, nil
}

func (h *InputHandler) HandleInput(senderIdentity string, data []byte) *ClipboardMessage {
	return h.handleInput(senderIdentity, data, nil)
}

func (h *InputHandler) handleInput(senderIdentity string, data []byte, current func() bool) *ClipboardMessage {
	if senderIdentity != h.masterIdentity {
		return nil
	}

	var msg BrowserInputMessage
	if err := json.Unmarshal(data, &msg); err != nil {
		log.Printf("Failed to parse input message: %v", err)
		return nil
	}

	h.mu.Lock()
	defer h.mu.Unlock()
	// A preceding X command can finish after the sender or publisher has gone.
	if current != nil && !current() {
		return nil
	}
	// Check when the consumer reaches the command. Reliable packets may
	// have waited in transport through a long pause of the worker.
	if msg.ExpiresMS != nil && *msg.ExpiresMS <= helperMillis() {
		h.releaseHeldButtonLocked()
		return nil
	}
	// Only the legacy sender uses application-level sequence numbers.
	if msg.Seq > 0 {
		if msg.Seq <= h.lastSeq {
			return nil
		}
		h.lastSeq = msg.Seq
	}

	switch msg.Type {
	case "resize":
		h.resize(msg.Data)
	case InputEventMouseMove:
		h.handleMouseMove(msg.Data)
	case InputEventNormalizedMouseMove, InputEventNormalizedDown, InputEventNormalizedUp, InputEventNormalizedClick, InputEventNormalizedScroll:
		h.handleNormalizedPointer(msg.Type, msg.Data)
	case InputEventMouseDown:
		h.handleMouseDown(msg.Data)
	case InputEventMouseUp:
		h.handleMouseUp(msg.Data)
	case InputEventClick:
		h.handleClick(msg.Data)
	case InputEventDoubleClick:
		h.handleDoubleClick(msg.Data)
	case InputEventScroll:
		h.handleScroll(msg.Data)
	case InputEventKeyDown:
		h.handleKeyDown(msg.Data)
	case InputEventKeyUp:
		h.handleKeyUp(msg.Data)
	case InputEventKeyPress:
		h.handleKeyPress(msg.Data)
	case InputEventClipboardCopy, InputEventClipboardPaste:
		if len(data) <= maxClipboardPacketBytes {
			return h.handleClipboard(msg.Type, msg.Data)
		}
	default:
		log.Printf("Unknown event type: %s", msg.Type)
	}
	return nil
}

func (h *InputHandler) handleMouseMove(data json.RawMessage) {
	var evt MouseEvent
	if err := json.Unmarshal(data, &evt); err != nil {
		log.Printf("Failed to parse mouse move: %v", err)
		return
	}
	h.moveMouse(evt.X, evt.Y)
}

type normalizedPointer struct {
	X      *float64 `json:"x"`
	Y      *float64 `json:"y"`
	Button int      `json:"btn"`
	DeltaX float64  `json:"dx"`
	DeltaY float64  `json:"dy"`
}

// Only coalesce modern, expiring motion. Check button state at consumption,
// after any preceding mouse-down or release has been applied.
func (h *InputHandler) isHover(data []byte) bool {
	var msg BrowserInputMessage
	if json.Unmarshal(data, &msg) != nil || msg.Type != InputEventNormalizedMouseMove ||
		msg.Seq != 0 || msg.ExpiresMS == nil || *msg.ExpiresMS <= helperMillis() {
		return false
	}
	var evt normalizedPointer
	if json.Unmarshal(msg.Data, &evt) != nil || evt.X == nil || evt.Y == nil || evt.Button != 0 {
		return false
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	return h.heldButton == 0
}

func (h *InputHandler) handleNormalizedPointer(eventType InputEventType, data json.RawMessage) {
	var evt normalizedPointer
	if err := json.Unmarshal(data, &evt); err != nil {
		log.Printf("Failed to parse normalized pointer input: %v", err)
		return
	}
	if evt.X == nil || evt.Y == nil {
		log.Print("Mouse position requires both normalized coordinates")
		return
	}
	x := screenPixel(*evt.X, h.displayWidth)
	y := screenPixel(*evt.Y, h.displayHeight)
	switch eventType {
	case InputEventNormalizedMouseMove:
		h.moveMouse(x, y)
	case InputEventNormalizedClick, InputEventNormalizedDown, InputEventNormalizedUp:
		if evt.Button < 1 || evt.Button > 3 {
			return
		}
		action := "click"
		if eventType == InputEventNormalizedDown {
			action = "mousedown"
		} else if eventType == InputEventNormalizedUp {
			action = "mouseup"
		}
		if err := h.xdotool.ButtonAt(x, y, evt.Button, action); err != nil {
			log.Printf("Failed to %s: %v", action, err)
		} else if eventType == InputEventNormalizedDown {
			h.heldButton = evt.Button
		} else if eventType == InputEventNormalizedUp {
			h.heldButton = 0
		}
	case InputEventNormalizedScroll:
		notchesX := accumulateWheelNotches(&h.scrollRemainderX, evt.DeltaX)
		notchesY := accumulateWheelNotches(&h.scrollRemainderY, evt.DeltaY)
		h.scrollAt(x, y, notchesX, notchesY)
	}
}

func (h *InputHandler) close() {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.releaseHeldButtonLocked()
	h.xdotool.closeKeys()
}

func (h *InputHandler) releaseHeldButton() {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.releaseHeldButtonLocked()
}

func (h *InputHandler) releaseHeldButtonLocked() {
	h.scrollRemainderX = 0
	h.scrollRemainderY = 0
	if h.xdotool != nil {
		h.xdotool.resetKeys()
	}
	if h.heldButton != 0 {
		if err := h.xdotool.MouseUp(h.heldButton); err != nil {
			log.Printf("Failed to release mouse: %v", err)
			return
		}
		h.heldButton = 0
	}
}

func (h *InputHandler) moveMouse(x, y int) {
	if err := h.xdotool.MouseMove(x, y); err != nil {
		log.Printf("Failed to move mouse: %v", err)
	}
}

func screenPixel(position float64, size int) int {
	return int(math.Round(min(1, max(0, position)) * float64(size-1)))
}

func (h *InputHandler) handleMouseDown(data json.RawMessage) {
	var evt MouseEvent
	if err := json.Unmarshal(data, &evt); err != nil {
		log.Printf("Failed to parse mouse down: %v", err)
		return
	}
	// Move to position first, then press button
	h.xdotool.MouseMove(evt.X, evt.Y)
	button := evt.Button
	if button == 0 {
		button = 1 // default to left click
	}
	if err := h.xdotool.MouseDown(button); err != nil {
		log.Printf("Failed to mouse down: %v", err)
	}
}

func (h *InputHandler) handleMouseUp(data json.RawMessage) {
	var evt MouseEvent
	if err := json.Unmarshal(data, &evt); err != nil {
		log.Printf("Failed to parse mouse up: %v", err)
		return
	}
	h.xdotool.MouseMove(evt.X, evt.Y)
	button := evt.Button
	if button == 0 {
		button = 1
	}
	if err := h.xdotool.MouseUp(button); err != nil {
		log.Printf("Failed to mouse up: %v", err)
	}
}

func (h *InputHandler) handleClick(data json.RawMessage) {
	var evt MouseEvent
	if err := json.Unmarshal(data, &evt); err != nil {
		log.Printf("Failed to parse click: %v", err)
		return
	}
	h.xdotool.MouseMove(evt.X, evt.Y)
	button := evt.Button
	if button == 0 {
		button = 1
	}

	if len(evt.Modifiers) > 0 {
		for _, mod := range evt.Modifiers {
			h.xdotool.KeyDown(mod, nil)
		}
		h.xdotool.Click(button)
		for _, mod := range evt.Modifiers {
			h.xdotool.KeyUp(mod, nil)
		}
	} else {
		if err := h.xdotool.Click(button); err != nil {
			log.Printf("Failed to click: %v", err)
		}
	}
}

func (h *InputHandler) handleDoubleClick(data json.RawMessage) {
	var evt MouseEvent
	if err := json.Unmarshal(data, &evt); err != nil {
		log.Printf("Failed to parse double click: %v", err)
		return
	}
	h.xdotool.MouseMove(evt.X, evt.Y)
	button := evt.Button
	if button == 0 {
		button = 1
	}
	if err := h.xdotool.DoubleClick(button); err != nil {
		log.Printf("Failed to double click: %v", err)
	}
}

func (h *InputHandler) handleScroll(data json.RawMessage) {
	var evt ScrollEvent
	if err := json.Unmarshal(data, &evt); err != nil {
		log.Printf("Failed to parse scroll: %v", err)
		return
	}
	h.scrollAt(evt.X, evt.Y, legacyWheelNotches(evt.DeltaX), legacyWheelNotches(evt.DeltaY))
}

const (
	pixelsPerWheelNotch = 40
	maxWheelNotches     = 10
)

func accumulateWheelNotches(remainder *float64, delta float64) int {
	total := *remainder + delta
	*remainder = math.Mod(total, pixelsPerWheelNotch)
	return int(min(maxWheelNotches, max(-maxWheelNotches, total/pixelsPerWheelNotch)))
}

func legacyWheelNotches(delta int) int {
	switch {
	case delta > 0:
		return min(maxWheelNotches, max(1, delta/pixelsPerWheelNotch))
	case delta < 0:
		return max(-maxWheelNotches, min(-1, delta/pixelsPerWheelNotch))
	default:
		return 0
	}
}

func (h *InputHandler) scrollAt(x, y, notchesX, notchesY int) {
	if notchesX == 0 && notchesY == 0 {
		return
	}
	if err := h.xdotool.ScrollAt(x, y, notchesX, notchesY); err != nil {
		log.Printf("Failed to scroll: %v", err)
	}
}

func (h *InputHandler) handleKeyDown(data json.RawMessage) {
	var evt KeyEvent
	if err := json.Unmarshal(data, &evt); err != nil {
		log.Printf("Failed to parse key down: %v", err)
		return
	}
	if err := h.xdotool.KeyDown(evt.Key, evt.Modifiers); err != nil {
		log.Printf("Failed to key down: %v", err)
	}
}

func (h *InputHandler) handleKeyUp(data json.RawMessage) {
	var evt KeyEvent
	if err := json.Unmarshal(data, &evt); err != nil {
		log.Printf("Failed to parse key up: %v", err)
		return
	}
	if err := h.xdotool.KeyUp(evt.Key, evt.Modifiers); err != nil {
		log.Printf("Failed to key up: %v", err)
	}
}

func (h *InputHandler) handleKeyPress(data json.RawMessage) {
	var evt KeyEvent
	if err := json.Unmarshal(data, &evt); err != nil {
		log.Printf("Failed to parse key press: %v", err)
		return
	}

	// For single printable characters without modifiers, use Type for better handling
	if utf8.RuneCountInString(evt.Key) == 1 && len(evt.Modifiers) == 0 {
		if err := h.xdotool.Type(evt.Key); err != nil {
			log.Printf("Failed to type: %v", err)
		}
	} else {
		if err := h.xdotool.Key(evt.Key, evt.Modifiers); err != nil {
			log.Printf("Failed to key press: %v", err)
		}
	}
}
