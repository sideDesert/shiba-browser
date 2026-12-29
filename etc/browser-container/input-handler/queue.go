package main

import (
	"context"
	"sync/atomic"
)

// Pion invokes the receive callback inline. Keep reading while X is busy so
// work queued behind a hung command can be discarded when that command fails.
type inputQueue struct {
	generation atomic.Uint64
	pending    chan queuedInput
}

type queuedInput struct {
	generation uint64
	apply      func()
}

func newInputQueue() *inputQueue {
	return &inputQueue{pending: make(chan queuedInput, 128)}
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
	case q.pending <- queuedInput{generation, apply}:
	default:
		// Never drop a mouse-up alone, leaving a drag active.
		q.invalidate()
	}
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
			if input.apply != nil && ctx.Err() == nil && input.generation == previous && input.generation == q.generation.Load() {
				input.apply()
				reconcile()
			}
		}
	}
}

func matchesTopic(topic, ownerSID, helperSID string) bool {
	return ownerSID != "" && helperSID != "" && (topic == "" || topic == editableFieldsTopic ||
		topic == "shiba.input."+ownerSID+"."+helperSID)
}
