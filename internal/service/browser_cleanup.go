package service

import (
	"context"
	"errors"
	"log"
	"maps"
	"time"

	"github.com/google/uuid"
	corev1 "k8s.io/api/core/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/types"
)

const browserOwnerGrace = 30 * time.Second

// A tab can disappear without sending LeaveCall. Track the browser instance,
// since a new browser for the same user reuses the pod name.
func (s *ContainerService) RunBrowserCleanup(ctx context.Context, logger *log.Logger) {
	absent := make(map[types.UID]time.Time)
	tick := time.NewTicker(5 * time.Second)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
			if err := s.sweepBrowsers(ctx, absent, time.Now); err != nil && ctx.Err() == nil {
				logger.Printf("browser cleanup: %v", err)
			}
		}
	}
}

func (s *ContainerService) sweepBrowsers(ctx context.Context, absent map[types.UID]time.Time, now func() time.Time) error {
	listCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	pods, err := s.kubeClient.CoreV1().Pods(browserNamespace).List(listCtx, metav1.ListOptions{LabelSelector: callLabel + "," + userLabel})
	cancel()
	if err != nil {
		clear(absent)
		return err
	}

	previous := maps.Clone(absent)
	clear(absent)
	var failed error
	for i := range pods.Items {
		pod := &pods.Items[i]
		owner, err := uuid.Parse(pod.Labels[userLabel])
		if err != nil || pod.Name != browserPodName(owner) {
			continue
		}
		if reclaimable(pod, now()) {
			deleteCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
			err := s.retirePod(deleteCtx, pod)
			cancel()
			if err != nil && !apierrors.IsConflict(err) {
				failed = errors.Join(failed, err)
			}
			continue
		}
		if browserSlotState(pod) != slotOccupied {
			continue
		}
		room := browserRoom(pod)
		if room == "" {
			continue
		}

		checkCtx, cancel := context.WithTimeout(ctx, 3*time.Second)
		viewers, err := s.livekit.ConnectedViewers(checkCtx, room)
		since, ok := previous[pod.UID]
		due := ok && now().Sub(since) >= browserOwnerGrace
		// A delayed negative reply can predate a rejoin. Confirm within the same deadline.
		if due && err == nil && !viewers[owner] {
			viewers, err = s.livekit.ConnectedViewers(checkCtx, room)
		}
		cancel()
		if err != nil {
			failed = errors.Join(failed, err)
			continue
		}
		if viewers[owner] {
			continue
		}
		if !ok {
			since = now()
		}
		absent[pod.UID] = since
		if due {
			deleteCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
			failed = errors.Join(failed, s.requestPodDeletion(deleteCtx, pod))
			cancel()
		}
	}
	return failed
}

func browserRoom(pod *corev1.Pod) string {
	for _, container := range pod.Spec.Containers {
		if container.Name != "shiba-browser" {
			continue
		}
		for _, env := range container.Env {
			if env.Name == "ROOM_NAME" {
				return env.Value
			}
		}
	}
	return ""
}
