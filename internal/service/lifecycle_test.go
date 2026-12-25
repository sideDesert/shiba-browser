package service

import (
	"testing"

	"github.com/google/uuid"
	v1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"

	"shiba/internal/models"
)

func TestScreeningLifecycle(t *testing.T) {
	call := &models.Call{IsActive: true}
	viewers := map[uuid.UUID]bool{}
	if screeningState(nil, viewers) != screeningAbsent {
		t.Fatal("no admission")
	}
	if screeningState(call, viewers) != screeningDormant {
		t.Fatal("waiting for first viewer")
	}
	id := uuid.New()
	viewers[id] = true
	if screeningState(call, viewers) != screeningLive {
		t.Fatal("viewer connected")
	}
	delete(viewers, id)
	if screeningState(call, viewers) != screeningDormant {
		t.Fatal("last viewer disconnected")
	}
}

func TestBrowserSlotLifecycle(t *testing.T) {
	if browserSlotState(nil) != slotFree {
		t.Fatal("empty slot")
	}
	for _, tc := range []struct {
		phase            v1.PodPhase
		active, deleting browserSlot
	}{
		{"", slotOccupied, slotTerminating},
		{v1.PodPending, slotOccupied, slotTerminating},
		{v1.PodRunning, slotOccupied, slotTerminating},
		{v1.PodUnknown, slotOccupied, slotTerminating},
		{v1.PodSucceeded, slotFinished, slotFinishedDeleting},
		{v1.PodFailed, slotFinished, slotFinishedDeleting},
	} {
		pod := &v1.Pod{Status: v1.PodStatus{Phase: tc.phase}}
		if got := browserSlotState(pod); got != tc.active {
			t.Errorf("%q: got %d, want %d", tc.phase, got, tc.active)
		}
		now := metav1.Now()
		pod.DeletionTimestamp = &now
		if got := browserSlotState(pod); got != tc.deleting {
			t.Errorf("deleting %q: got %d, want %d", tc.phase, got, tc.deleting)
		}
	}
}
