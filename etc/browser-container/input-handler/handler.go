package main

import (
	"encoding/json"
	"log"
	"math"
	"sync"
	"unicode/utf8"
)

// InputHandler processes browser input events
type InputHandler struct {
	xdotool        *XdotoolExecutor
	displayWidth   int
	displayHeight  int
	masterIdentity string
	lastSeq        uint32
	mu             sync.Mutex
}

// NewInputHandler creates a new input handler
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

// HandleInput processes an incoming input event
func (h *InputHandler) HandleInput(senderIdentity string, data []byte) {
	// Validate sender is the master
	if senderIdentity != h.masterIdentity {
		log.Printf("Ignoring input from non-master: %s (expected: %s)", senderIdentity, h.masterIdentity)
		return
	}

	var msg BrowserInputMessage
	if err := json.Unmarshal(data, &msg); err != nil {
		log.Printf("Failed to parse input message: %v", err)
		return
	}

	h.mu.Lock()
	defer h.mu.Unlock()
	// Only the legacy sender uses application-level sequence numbers.
	if msg.Seq > 0 {
		if msg.Seq <= h.lastSeq {
			return
		}
		h.lastSeq = msg.Seq
	}

	// Process by event type
	switch msg.Type {
	case InputEventMouseMove:
		h.handleMouseMove(msg.Data)
	case InputEventNormalizedMouseMove, InputEventNormalizedClick, InputEventNormalizedScroll:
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
	default:
		log.Printf("Unknown event type: %s", msg.Type)
	}
}

func (h *InputHandler) handleMouseMove(data json.RawMessage) {
	var evt MouseEvent
	if err := json.Unmarshal(data, &evt); err != nil {
		log.Printf("Failed to parse mouse move: %v", err)
		return
	}
	h.moveMouse(evt.X, evt.Y)
}

func (h *InputHandler) handleNormalizedPointer(eventType InputEventType, data json.RawMessage) {
	var evt struct {
		X      *float64 `json:"x"`
		Y      *float64 `json:"y"`
		Button int      `json:"btn"`
		DeltaX int      `json:"dx"`
		DeltaY int      `json:"dy"`
	}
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
	case InputEventNormalizedClick:
		if evt.Button < 1 || evt.Button > 3 {
			return
		}
		if err := h.xdotool.ClickAt(x, y, evt.Button); err != nil {
			log.Printf("Failed to click: %v", err)
		}
	case InputEventNormalizedScroll:
		h.scrollAt(x, y, evt.DeltaX, evt.DeltaY)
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

	// Handle modifier keys for click
	if len(evt.Modifiers) > 0 {
		// Press modifiers, click, release modifiers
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
	h.scrollAt(evt.X, evt.Y, evt.DeltaX, evt.DeltaY)
}

func (h *InputHandler) scrollAt(x, y, deltaX, deltaY int) {
	if deltaX == 0 && deltaY == 0 {
		return
	}
	if err := h.xdotool.MouseMove(x, y); err != nil {
		log.Printf("Failed to move to scroll position: %v", err)
		return
	}
	if err := h.xdotool.Scroll(deltaX, deltaY); err != nil {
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
