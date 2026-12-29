package service

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
	v1 "k8s.io/api/core/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
)

const (
	browserGrantLifetime = 2 * time.Minute
	terminalRetention    = 5 * time.Minute
)

// Match this service's launch, including the unique credential references.
// Pod names alone are reused across successive calls by the same owner.
func browserAttempt(pod *v1.Pod) string {
	owner, err := uuid.Parse(pod.Labels[userLabel])
	if err != nil || pod.Name != browserPodName(owner) || pod.Spec.RestartPolicy != v1.RestartPolicyNever || len(pod.Spec.Containers) != 1 {
		return ""
	}
	if _, err := uuid.Parse(pod.Labels[callLabel]); err != nil {
		return ""
	}
	c := pod.Spec.Containers[0]
	if c.Name != "shiba-browser" {
		return ""
	}
	var identity, master, room, grant, input string
	for _, env := range c.Env {
		switch env.Name {
		case "ROOM_NAME":
			room = env.Value
		case "MASTER_IDENTITY":
			master = env.Value
		case "PARTICIPANT_IDENTITY":
			identity = env.Value
		case "LIVEKIT_TOKEN", "LIVEKIT_INPUT_TOKEN":
			if env.ValueFrom != nil && env.ValueFrom.SecretKeyRef != nil {
				ref := env.ValueFrom.SecretKeyRef
				if env.Name == "LIVEKIT_TOKEN" && ref.Key == "publish" {
					grant = ref.Name
				}
				if env.Name == "LIVEKIT_INPUT_TOKEN" && ref.Key == "input" {
					input = ref.Name
				}
			}
		}
	}
	suffix, ok := strings.CutPrefix(identity, pod.Name+"-")
	if _, err := uuid.Parse(suffix); !ok || err != nil || master != owner.String() || room == "" || grant != "tokens-"+identity || input != grant {
		return ""
	}
	return identity
}

func pendingPhase(pod *v1.Pod, now time.Time) string {
	// Tokens are minted before Pod creation. A worker still waiting for a
	// node past that lifetime cannot have used either grant. A bound worker
	// may have joined even when the status written by its kubelet is stale.
	if !pod.CreationTimestamp.IsZero() && now.Sub(pod.CreationTimestamp.Time) >= browserGrantLifetime {
		if pod.Spec.NodeName == "" && pod.Status.StartTime == nil && len(pod.Status.ContainerStatuses) == 0 && pod.UID != "" && pod.ResourceVersion != "" && browserAttempt(pod) != "" {
			return "Expired"
		}
		return "Delayed"
	}
	for _, condition := range pod.Status.Conditions {
		if condition.Type == v1.PodScheduled && condition.Status == v1.ConditionFalse && condition.Reason == v1.PodReasonUnschedulable {
			return "Unschedulable"
		}
	}
	for _, c := range pod.Status.ContainerStatuses {
		if c.Name == "shiba-browser" && c.State.Waiting != nil {
			switch c.State.Waiting.Reason {
			case "ImagePullBackOff", "InvalidImageName":
				return "Delayed"
			}
		}
	}
	return string(v1.PodPending)
}

func reclaimable(pod *v1.Pod, now time.Time) bool {
	if pod.DeletionTimestamp != nil || pod.UID == "" || pod.ResourceVersion == "" {
		return false
	}
	if pod.Status.Phase == v1.PodPending {
		return pendingPhase(pod, now) == "Expired"
	}
	if browserSlotState(pod) != slotFinished || browserAttempt(pod) == "" {
		return false
	}
	for _, c := range pod.Status.ContainerStatuses {
		end := c.State.Terminated
		if c.Name == "shiba-browser" && end != nil && !end.FinishedAt.IsZero() && now.Sub(end.FinishedAt.Time) >= terminalRetention {
			return true
		}
	}
	return false
}

// Compare both fields. A scheduler can assign the same UID between
// observing an expired Pending pod and issuing this delete.
func (s *ContainerService) retirePod(ctx context.Context, pod *v1.Pod) error {
	if pod.UID == "" || pod.ResourceVersion == "" || browserAttempt(pod) == "" {
		return ErrProfileUnavailable
	}
	err := s.kubeClient.CoreV1().Pods(browserNamespace).Delete(ctx, pod.Name, metav1.DeleteOptions{Preconditions: &metav1.Preconditions{UID: &pod.UID, ResourceVersion: &pod.ResourceVersion}})
	if apierrors.IsNotFound(err) {
		return nil
	}
	return err
}

// Do not hold the owner transaction through the normal 25s shutdown wait.
func (s *ContainerService) prepareSlot(ctx context.Context, pod *v1.Pod, callID uuid.UUID) error {
	switch browserSlotState(pod) {
	case slotFree:
		return nil
	case slotTerminating, slotFinishedDeleting:
		return ErrProfileUnavailable
	case slotOccupied:
		if !reclaimable(pod, time.Now()) {
			if pod.Labels[callLabel] != callID.String() {
				return ErrBrowserInUse
			}
			return ErrBrowserAlreadyActive
		}
	}
	if err := s.retirePod(ctx, pod); err != nil {
		if apierrors.IsConflict(err) {
			return ErrProfileUnavailable
		}
		return err
	}
	_, err := s.kubeClient.CoreV1().Pods(browserNamespace).Get(ctx, pod.Name, metav1.GetOptions{})
	if apierrors.IsNotFound(err) {
		return nil
	}
	if err == nil {
		return ErrProfileUnavailable
	}
	return err
}

// A canceled Create can lose the response after Kubernetes accepted it.
// Resolve that one attempt only, without waiting for profile teardown.
func (s *ContainerService) rollbackLaunch(ctx context.Context, owner uuid.UUID, identity string, created *v1.Pod, cause error) error {
	cleanup, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
	defer cancel()
	failed := errors.Join(ErrContainerStartFailed, cause)
	if created == nil {
		pod, err := s.userPod(cleanup, owner)
		if err != nil {
			return errors.Join(failed, err)
		}
		if pod == nil || browserAttempt(pod) != identity {
			return failed
		}
		created = pod
	}
	if created.UID == "" {
		return failed
	}
	return errors.Join(failed, s.requestPodDeletion(cleanup, created))
}
