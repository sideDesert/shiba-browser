package main

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"os/exec"
	"strings"
	"time"

	lksdk "github.com/livekit/server-sdk-go/v2"
)

const (
	transient = 75
	denied    = 77
)

// The payload is only a local cutoff for reusing the startup token. LiveKit
// verifies the signed token. Never copy the SDK's refreshed session credentials.
func retryWindow(token, owner, publisher, room string, now time.Time) bool {
	parts := strings.Split(token, ".")
	if len(parts) != 3 || owner == "" || room == "" || !strings.HasPrefix(publisher, "browser-"+owner+"-") {
		return false
	}
	payload, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return false
	}
	var grant struct {
		Exp   int64
		Sub   string
		Video struct{ Room string }
	}
	return json.Unmarshal(payload, &grant) == nil && grant.Sub == "input-"+publisher &&
		grant.Video.Room == room && grant.Exp > now.Add(5*time.Second).Unix()
}

func connectStatus(err error) int {
	if errors.Is(err, lksdk.ErrCannotDialSignal) || errors.Is(err, lksdk.ErrCannotConnectSignal) ||
		errors.Is(err, lksdk.ErrConnectionTimeout) {
		return transient
	}
	return denied
}

func disconnectStatus(reason lksdk.DisconnectionReason) int {
	// Removal, room closure and identity replacement are all room-requested
	// leaves in the pinned SDK. Only its exhausted transport path reports Failed.
	if reason == lksdk.Failed {
		return transient
	}
	return denied
}

// A forced mouseup can activate the original target. Do not resume a drag
// or synthesize any events if the old helper died while a button was down.
func pointerReady(parent context.Context) bool {
	ctx, cancel := context.WithTimeout(parent, time.Second)
	defer cancel()
	return exec.CommandContext(ctx, "pointer-ready").Run() == nil
}
