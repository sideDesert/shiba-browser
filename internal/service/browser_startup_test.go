package service

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	v1 "k8s.io/api/core/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/runtime"
	"k8s.io/apimachinery/pkg/types"
	"k8s.io/client-go/kubernetes/fake"
	kt "k8s.io/client-go/testing"

	"shiba/internal/livekit"
)

func startupService() (*ContainerService, *fake.Clientset) {
	k := fake.NewSimpleClientset()
	return NewContainerService(nil, nil, livekit.NewClient("http://127.0.0.1:1", "key", "test-only"), k, "test-browser"), k
}

// Use the real launch spec (including its Secret refs), adding only apiserver fields.
func startupPod(t *testing.T, owner, call uuid.UUID) *v1.Pod {
	t.Helper()
	svc, k := startupService()
	if _, err := svc.launch(t.Context(), owner, call, "test-room"); err != nil {
		t.Fatal(err)
	}
	p, err := k.CoreV1().Pods(browserNamespace).Get(t.Context(), browserPodName(owner), metav1.GetOptions{})
	if err != nil {
		t.Fatal(err)
	}
	p.UID = "original"
	p.ResourceVersion = "12"
	p.CreationTimestamp = metav1.NewTime(time.Now().Add(-125 * time.Second))
	p.Status.Phase = v1.PodPending
	return p
}

func TestBrowserStartupStatus(t *testing.T) {
	owner, call := uuid.New(), uuid.New()
	old := startupPod(t, owner, call)
	for _, tc := range []struct {
		name, want string
		change     func(*v1.Pod)
	}{
		{"expired", "Expired", func(*v1.Pod) {}},
		{"pending", "Pending", func(p *v1.Pod) { p.CreationTimestamp = metav1.Now() }},
		{"no timestamp", "Pending", func(p *v1.Pod) { p.CreationTimestamp = metav1.Time{} }},
		{"unschedulable", "Unschedulable", func(p *v1.Pod) {
			p.CreationTimestamp = metav1.Now()
			p.Status.Conditions = []v1.PodCondition{{Type: v1.PodScheduled, Status: v1.ConditionFalse, Reason: v1.PodReasonUnschedulable}}
		}},
		{"mount delay", "Delayed", func(p *v1.Pod) { p.Spec.NodeName = "host" }},
		{"image delay", "Delayed", func(p *v1.Pod) {
			p.Spec.NodeName = "host"
			p.Status.ContainerStatuses = []v1.ContainerStatus{{State: v1.ContainerState{Waiting: &v1.ContainerStateWaiting{Reason: "ImagePullBackOff"}}}}
		}},
		{"image backoff", "Delayed", func(p *v1.Pod) {
			p.CreationTimestamp = metav1.Now()
			p.Status.ContainerStatuses = []v1.ContainerStatus{{Name: "shiba-browser", State: v1.ContainerState{Waiting: &v1.ContainerStateWaiting{Reason: "ImagePullBackOff"}}}}
		}},
		{"invalid image", "Delayed", func(p *v1.Pod) {
			p.CreationTimestamp = metav1.Now()
			p.Status.ContainerStatuses = []v1.ContainerStatus{{Name: "shiba-browser", State: v1.ContainerState{Waiting: &v1.ContainerStateWaiting{Reason: "InvalidImageName"}}}}
		}},
		{"waiting for secret", "Pending", func(p *v1.Pod) {
			p.CreationTimestamp = metav1.Now()
			p.Status.ContainerStatuses = []v1.ContainerStatus{{Name: "shiba-browser", State: v1.ContainerState{Waiting: &v1.ContainerStateWaiting{Reason: "CreateContainerConfigError"}}}}
		}},
		{"running", "Running", func(p *v1.Pod) { p.Status.Phase = v1.PodRunning }},
		{"unknown", "Unknown", func(p *v1.Pod) { p.Status.Phase = v1.PodUnknown }},
		{"finished", "Failed", func(p *v1.Pod) { p.Status.Phase = v1.PodFailed }},
		{"terminating", "Terminating", func(p *v1.Pod) { now := metav1.Now(); p.DeletionTimestamp = &now }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			p := old.DeepCopy()
			tc.change(p)
			status := browserStatus(browserFromPod(call, p))
			if status.Container.Phase != tc.want {
				t.Fatalf("phase %q, want %q", status.Container.Phase, tc.want)
			}
			active := tc.want == "Delayed" || tc.want == "Unschedulable" || tc.want == "Running" || tc.want == "Pending"
			if status.IsActive != active {
				t.Fatalf("wrong activity for %q", tc.want)
			}
		})
	}
}

func TestBrowserStartupReclaim(t *testing.T) {
	owner, call := uuid.New(), uuid.New()
	old := startupPod(t, owner, call)
	for _, mode := range []string{"expired", "scheduled", "finished", "running", "terminating", "delayed"} {
		t.Run(mode, func(t *testing.T) {
			svc, k := startupService()
			pod := old.DeepCopy()
			switch mode {
			case "delayed":
				pod.Spec.NodeName = "late-host"
			case "running":
				pod.Status.Phase = v1.PodRunning
			case "finished", "terminating":
				pod.Status.Phase = v1.PodFailed
			}
			if err := k.Tracker().Add(pod); err != nil {
				t.Fatal(err)
			}
			deletes := 0
			k.PrependReactor("delete", "pods", func(a kt.Action) (bool, runtime.Object, error) {
				deletes++
				pre := a.(kt.DeleteAction).GetDeleteOptions().Preconditions
				if pre == nil || pre.UID == nil || *pre.UID != old.UID || pre.ResourceVersion == nil || *pre.ResourceVersion != old.ResourceVersion {
					t.Fatal("missing exact deletion preconditions")
				}
				if mode == "scheduled" {
					pod.Spec.NodeName = "assigned"
					pod.ResourceVersion = "13"
					if err := k.Tracker().Update(v1.SchemeGroupVersion.WithResource("pods"), pod, browserNamespace); err != nil {
						t.Fatal(err)
					}
					return true, nil, apierrors.NewConflict(v1.Resource("pods"), pod.Name, errors.New("new version"))
				}
				if mode == "terminating" {
					return true, nil, nil
				}
				return false, nil, nil
			})
			ctx, cancel := context.WithTimeout(t.Context(), time.Second)
			defer cancel()
			_, err := svc.launch(ctx, owner, call, "test-room")
			switch mode {
			case "scheduled", "terminating":
				if !errors.Is(err, ErrProfileUnavailable) || deletes != 1 {
					t.Fatalf("unsafe or unbounded cleanup: deletes=%d error=%v", deletes, err)
				}
				current, err := svc.userPod(t.Context(), owner)
				if err != nil || current == nil || current.UID != old.UID || current.ResourceVersion != pod.ResourceVersion {
					t.Fatal("changed worker replaced")
				}
			case "running", "delayed":
				if !errors.Is(err, ErrBrowserAlreadyActive) || deletes != 0 {
					t.Fatalf("attempted same-call replacement: %v", err)
				}
				if _, err := svc.launch(ctx, owner, uuid.New(), "other-room"); !errors.Is(err, ErrBrowserInUse) || deletes != 0 {
					t.Fatalf("attempted cross-call replacement: %v", err)
				}
			default:
				if err != nil || deletes != 1 {
					t.Fatalf("reclaim failed: deletes=%d error=%v", deletes, err)
				}
			}
		})
	}
}

func TestBrowserStartupAmbiguousCreate(t *testing.T) {
	for _, mode := range []string{"canceled-create", "replacement", "failed-secret"} {
		t.Run(mode, func(t *testing.T) {
			owner, call := uuid.New(), uuid.New()
			svc, k := startupService()
			ctx, cancel := context.WithCancel(t.Context())
			defer cancel()
			k.PrependReactor("create", "pods", func(a kt.Action) (bool, runtime.Object, error) {
				p := a.(kt.CreateAction).GetObject().(*v1.Pod).DeepCopy()
				p.Namespace = browserNamespace
				p.UID = "accepted"
				if mode == "replacement" {
					p = startupPod(t, owner, call)
					p.UID = "replacement"
				}
				if err := k.Tracker().Add(p); err != nil {
					t.Fatal(err)
				}
				if mode == "failed-secret" {
					return true, p, nil
				}
				cancel()
				return true, nil, context.Canceled
			})
			k.PrependReactor("create", "secrets", func(a kt.Action) (bool, runtime.Object, error) {
				secret := a.(kt.CreateAction).GetObject().(*v1.Secret)
				if len(secret.OwnerReferences) != 1 || secret.OwnerReferences[0].UID != "accepted" {
					t.Fatal("wrong secret owner")
				}
				return true, nil, context.DeadlineExceeded
			})
			deletes := 0
			k.PrependReactor("delete", "pods", func(a kt.Action) (bool, runtime.Object, error) {
				pre := a.(kt.DeleteAction).GetDeleteOptions().Preconditions
				if pre == nil || pre.UID == nil || *pre.UID != "accepted" {
					t.Fatal("deleted another launch")
				}
				deletes++
				return false, nil, nil
			})
			if _, err := svc.launch(ctx, owner, call, "test-room"); !errors.Is(err, ErrContainerStartFailed) {
				t.Fatalf("unexpected result %v", err)
			}
			want := 1
			if mode == "replacement" {
				want = 0
			}
			if deletes != want {
				t.Fatalf("got %d pod deletes, want %d", deletes, want)
			}
			if _, err := k.CoreV1().PersistentVolumeClaims(browserNamespace).Get(t.Context(), browserPVCName(owner), metav1.GetOptions{}); err != nil {
				t.Fatal("lost profile")
			}
		})
	}
}

func TestBrowserStartupSweeper(t *testing.T) {
	svc, k := startupService()
	now := time.Now()
	pods := k.CoreV1().Pods(browserNamespace)
	var expected []string
	for _, mode := range []string{"expired", "terminal", "recent", "untimed", "foreign", "conflict"} {
		pod := startupPod(t, uuid.New(), uuid.New())
		if mode != "expired" {
			pod.Status.Phase = v1.PodFailed
			end := metav1.NewTime(now.Add(-5 * time.Minute))
			if mode == "recent" {
				end = metav1.NewTime(now.Add(-299 * time.Second))
			}
			if mode == "untimed" {
				end = metav1.Time{}
			}
			if mode == "foreign" {
				pod.Spec.Containers[0].Env = nil
			}
			pod.Status.ContainerStatuses = []v1.ContainerStatus{{Name: "shiba-browser", State: v1.ContainerState{Terminated: &v1.ContainerStateTerminated{FinishedAt: end}}}}
		}
		if mode == "conflict" {
			pod.ResourceVersion = "22"
		}
		if mode != "expired" && mode != "terminal" {
			expected = append(expected, pod.Name)
		}
		if err := k.Tracker().Add(pod); err != nil {
			t.Fatal(err)
		}
	}
	k.PrependReactor("delete", "pods", func(a kt.Action) (bool, runtime.Object, error) {
		pre := a.(kt.DeleteAction).GetDeleteOptions().Preconditions
		if pre == nil || pre.UID == nil || *pre.UID != "original" || pre.ResourceVersion == nil {
			t.Fatal("unsafe sweep")
		}
		if *pre.ResourceVersion == "22" {
			return true, nil, apierrors.NewConflict(v1.Resource("pods"), "replaced", errors.New("new version"))
		}
		return false, nil, nil
	})
	if err := svc.sweepBrowsers(t.Context(), make(map[types.UID]time.Time), func() time.Time { return now }); err != nil {
		t.Fatal(err)
	}
	for _, name := range expected {
		if _, err := pods.Get(t.Context(), name, metav1.GetOptions{}); err != nil {
			t.Fatal("unsafe removal", name)
		}
	}
	current, err := pods.List(t.Context(), metav1.ListOptions{})
	if err != nil || len(current.Items) != len(expected) {
		t.Fatalf("sweep left %d pods, want %d: %v", len(current.Items), len(expected), err)
	}
}
