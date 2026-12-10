package main

import "encoding/json"

// InputEventType defines the type of browser input event
type InputEventType string

const (
	InputEventMouseMove           InputEventType = "mouse_move"
	InputEventNormalizedMouseMove InputEventType = "mouse_move_normalized"
	InputEventNormalizedClick     InputEventType = "click_normalized"
	InputEventNormalizedScroll    InputEventType = "scroll_normalized"
	InputEventMouseDown           InputEventType = "mouse_down"
	InputEventMouseUp             InputEventType = "mouse_up"
	InputEventClick               InputEventType = "click"
	InputEventDoubleClick         InputEventType = "double_click"
	InputEventScroll              InputEventType = "scroll"
	InputEventKeyDown             InputEventType = "key_down"
	InputEventKeyUp               InputEventType = "key_up"
	InputEventKeyPress            InputEventType = "key_press"
)

// BrowserInputMessage is the wrapper for all input events
type BrowserInputMessage struct {
	Type      InputEventType  `json:"type"`
	Timestamp int64           `json:"ts"`
	Seq       uint32          `json:"seq"`
	Data      json.RawMessage `json:"data"`
}

// MouseEvent for mouse movements and clicks
type MouseEvent struct {
	X         int      `json:"x"`
	Y         int      `json:"y"`
	Button    int      `json:"btn,omitempty"`
	Modifiers []string `json:"mod,omitempty"`
}

// ScrollEvent for scroll wheel
type ScrollEvent struct {
	X      int `json:"x"`
	Y      int `json:"y"`
	DeltaX int `json:"dx"`
	DeltaY int `json:"dy"`
}

// KeyEvent for keyboard input
type KeyEvent struct {
	Key       string   `json:"key"`
	Code      string   `json:"code,omitempty"`
	Modifiers []string `json:"mod,omitempty"`
}
