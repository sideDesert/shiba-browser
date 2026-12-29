package main

import (
	"context"
	"sync/atomic"
	"time"
)

// Pion invokes the receive callback inline. Keep reading while X is busy so
// work queued behind a hung command can be discarded when that command fails.
type inputQueue struct {
	generation atomic.Uint64
	pending    chan queuedInput
	probing    atomic.Bool
	nextProbe  time.Time // accessed only while holding probing
}

type queuedInput struct {
	generation uint64
	apply      func()
	probe      bool
}

func newInputQueue() *inputQueue {
	// A single health probe can wait without taking a slot from input.
	return &inputQueue{pending: make(chan queuedInput, 128+1)}
}

func (q *inputQueue) invalidate() {
	q.generation.Add(1)
}

// A disconnect can arrive while no command is pending. Wake the consumer
// so it alone ends the old drag, before it accepts another button-down.
func (q *inputQueue) reset() {
	q.invalidate()
	select {
	case q.pending <- queuedInput{}:
	default:
	}
}

func (q *inputQueue) offer(generation uint64, apply func()) {
	select {
	case q.pending <- queuedInput{generation: generation, apply: apply}:
	default:
		// Never drop a mouse-up alone, leaving a drag active.
		q.invalidate()
	}
}

// A response means the input consumer reached this marker. Do not send
// on the consumer itself: opening the outbound data channel can block.
func (q *inputQueue) probe(generation uint64, reply func()) {
	if !q.probing.CompareAndSwap(false, true) {
		return
	}
	now := time.Now()
	if !now.Before(q.nextProbe) {
		q.nextProbe = now.Add(250 * time.Millisecond)
		select {
		case q.pending <- queuedInput{generation: generation, apply: reply, probe: true}:
			return
		default: // A probe must never invalidate a pending input or drag.
		}
	}
	q.probing.Store(false)
}

func (q *inputQueue) run(ctx context.Context, release func()) {
	var previous uint64
	reconcile := func() {
		if next := q.generation.Load(); next != previous {
			previous = next
			release()
		}
	}
	for {
		select {
		case <-ctx.Done():
			return
		case input := <-q.pending:
			reconcile()
			current := ctx.Err() == nil && input.generation == previous && input.generation == q.generation.Load()
			if input.probe {
				if !current {
					q.probing.Store(false)
					continue
				}
				go func() {
					defer q.probing.Store(false)
					input.apply()
				}()
			} else if current && input.apply != nil {
				input.apply()
				reconcile()
			}
		}
	}
}

func matchesTopic(topic, ownerSID, helperSID string) bool {
	return ownerSID != "" && helperSID != "" && (topic == "" || topic == editableFieldsTopic ||
		topic == "shiba.input."+ownerSID+"."+helperSID || topic == healthTopic(ownerSID, helperSID))
}

func healthTopic(ownerSID, helperSID string) string {
	return "shiba.health." + ownerSID + "." + helperSID
}

func validProbe(payload []byte) bool {
	if len(payload) != 16 {
		return false
	}
	for _, b := range payload {
		if !(b >= '0' && b <= '9' || b >= 'a' && b <= 'f') {
			return false
		}
	}
	return true
}
