package service

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	v1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/runtime"
	"k8s.io/client-go/kubernetes/fake"
	kt "k8s.io/client-go/testing"
)

// A successful Delete leaves the Pod present during graceful profile flush.
// Closing a call must be able to commit without waiting out the whole grace.
func TestEndScreeningDuringGracefulShutdown(t *testing.T) {
	call, owner := uuid.New(), uuid.New()
	pod := &v1.Pod{ObjectMeta: metav1.ObjectMeta{Name: browserPodName(owner), Namespace: browserNamespace, UID: "still-flushing", Labels: map[string]string{userLabel: owner.String(), callLabel: call.String()}}}
	k := fake.NewSimpleClientset(pod)
	s := &ContainerService{kubeClient: k}
	deletes := 0
	k.PrependReactor("delete", "pods", func(a kt.Action) (bool, runtime.Object, error) {
		deletes++
		options := a.(kt.DeleteAction).GetDeleteOptions()
		if options.Preconditions == nil || options.Preconditions.UID == nil || *options.Preconditions.UID != pod.UID || options.GracePeriodSeconds != nil {
			t.Fatal("expected graceful UID-guarded deletion")
		}
		when := metav1.Now()
		pod.DeletionTimestamp = &when
		return true, nil, k.Tracker().Update(a.GetResource(), pod, browserNamespace)
	})
	ctx, cancel := context.WithTimeout(t.Context(), 500*time.Millisecond)
	defer cancel()
	for range 2 {
		if err := s.StopBrowserInternal(ctx, call); err != nil {
			t.Fatal(err)
		}
	}
	if deletes != 1 {
		t.Fatalf("deletions: %d", deletes)
	}
	if err := s.prepareSlot(t.Context(), pod, call); !errors.Is(err, ErrProfileUnavailable) {
		t.Fatalf("flushing profile exposed to new launch: %v", err)
	}
}
