package main

import "encoding/json"

type InputEventType string

const (
	InputEventMouseMove           InputEventType = "mouse_move"
	InputEventNormalizedMouseMove InputEventType = "mouse_move_normalized"
	InputEventNormalizedDown      InputEventType = "mouse_down_normalized"
	InputEventNormalizedUp        InputEventType = "mouse_up_normalized"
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
	InputEventClipboardCopy       InputEventType = "clipboard_copy"
	InputEventClipboardPaste      InputEventType = "clipboard_paste"
)

type ClipboardMessage struct {
	ID    string  `json:"id,omitempty"`
	Text  *string `json:"text,omitempty"`
	Error string  `json:"error,omitempty"`
}

type BrowserInputMessage struct {
	Type      InputEventType  `json:"type"`
	ExpiresMS *int64          `json:"expiresMs,omitempty"`
	Timestamp int64           `json:"ts"`
	Seq       uint32          `json:"seq"`
	Data      json.RawMessage `json:"data"`
}

type MouseEvent struct {
	X         int      `json:"x"`
	Y         int      `json:"y"`
	Button    int      `json:"btn,omitempty"`
	Modifiers []string `json:"mod,omitempty"`
}

type ScrollEvent struct {
	X      int `json:"x"`
	Y      int `json:"y"`
	DeltaX int `json:"dx"`
	DeltaY int `json:"dy"`
}

type KeyEvent struct {
	Key       string   `json:"key"`
	Code      string   `json:"code,omitempty"`
	Modifiers []string `json:"mod,omitempty"`
}
