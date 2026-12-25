package service

import (
	"context"
	"errors"
	"log"
	"time"

	"github.com/google/uuid"
)

// Check actual LiveKit presence so a crashed tab cannot leave a browser running.
// A temporary disconnect has a grace period before the next check.
func (s *CallService) RunDirectCleanup(ctx context.Context, logger *log.Logger) {
	tick := time.NewTicker(15 * time.Second)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
			err := s.chatroomRepo.SweepDirect(ctx, func(ctx context.Context, room string, caller, recipient uuid.UUID) (bool, error) {
				viewers, err := s.livekit.ConnectedViewers(ctx, room)
				return viewers[caller] && (recipient == uuid.Nil || viewers[recipient]), err
			}, s.livekit.DeleteRoom)
			if err != nil && !errors.Is(err, context.Canceled) {
				logger.Printf("direct call cleanup: %v", err)
			}
		}
	}
}
