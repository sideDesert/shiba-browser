package service

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	corev1 "k8s.io/api/core/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	"k8s.io/apimachinery/pkg/api/resource"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/util/wait"

	"shiba/internal/models"
	"shiba/internal/repository"
)

const (
	userLabel = "shibabrowser.xyz/user-id"
	callLabel = "shibabrowser.xyz/call-id"
)

var ErrBrowserInUse = errors.New("browser is already running in another room")
var ErrProfileUnavailable = errors.New("browser profile unavailable")

func browserPVCName(id uuid.UUID) string { return "browser-profile-" + id.String() }

func (s *ContainerService) CreateUserPVCIfMissing(ctx context.Context, id uuid.UUID) error {
	claims := s.kubeClient.CoreV1().PersistentVolumeClaims(browserNamespace)
	name := browserPVCName(id)
	claim, err := claims.Get(ctx, name, metav1.GetOptions{})
	if apierrors.IsNotFound(err) {
		claim, err = claims.Create(ctx, &corev1.PersistentVolumeClaim{
			ObjectMeta: metav1.ObjectMeta{Name: name, Labels: map[string]string{userLabel: id.String()}},
			Spec: corev1.PersistentVolumeClaimSpec{
				AccessModes: []corev1.PersistentVolumeAccessMode{s.profileMode},
				Resources:   corev1.VolumeResourceRequirements{Requests: corev1.ResourceList{corev1.ResourceStorage: resource.MustParse("1Gi")}},
			},
		}, metav1.CreateOptions{})
		if apierrors.IsAlreadyExists(err) {
			claim, err = claims.Get(ctx, name, metav1.GetOptions{})
		}
	}
	if err != nil {
		return err
	}
	if claim.Labels[userLabel] != id.String() || claim.DeletionTimestamp != nil || claim.Status.Phase == corev1.ClaimLost || len(claim.Spec.AccessModes) != 1 || claim.Spec.AccessModes[0] != s.profileMode {
		return ErrProfileUnavailable
	}
	return nil
}

func (s *ContainerService) userPod(ctx context.Context, id uuid.UUID) (*corev1.Pod, error) {
	p, err := s.kubeClient.CoreV1().Pods(browserNamespace).Get(ctx, browserPodName(id), metav1.GetOptions{})
	if apierrors.IsNotFound(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if p.Labels[userLabel] != id.String() {
		return nil, ErrProfileUnavailable
	}
	return p, nil
}

func (s *ContainerService) UserBrowserStatus(ctx context.Context, id uuid.UUID) (*models.BrowserStatusResponse, error) {
	pod, err := s.userPod(ctx, id)
	if err != nil {
		return nil, err
	}
	if pod == nil {
		return &models.BrowserStatusResponse{}, nil
	}
	call, err := uuid.Parse(pod.Labels[callLabel])
	if err != nil {
		return nil, err
	}
	return browserStatus(browserFromPod(call, pod)), nil
}

func browserStatus(browser *models.BrowserContainer) *models.BrowserStatusResponse {
	result := &models.BrowserStatusResponse{Container: browser}
	if browser != nil {
		switch browser.Phase {
		case "Running", "Pending", "Unschedulable", "Delayed":
			result.IsActive = true
		}
	}
	return result
}

func (s *ContainerService) requestPodDeletion(ctx context.Context, pod *corev1.Pod) error {
	pods := s.kubeClient.CoreV1().Pods(browserNamespace)
	err := pods.Delete(ctx, pod.Name, metav1.DeleteOptions{Preconditions: &metav1.Preconditions{UID: &pod.UID}})
	if apierrors.IsNotFound(err) {
		return nil
	}
	return err
}

func (s *ContainerService) deletePod(ctx context.Context, pod *corev1.Pod) error {
	if err := s.requestPodDeletion(ctx, pod); err != nil {
		return err
	}
	pods := s.kubeClient.CoreV1().Pods(browserNamespace)
	return wait.PollUntilContextTimeout(ctx, 200*time.Millisecond, 25*time.Second, true, func(ctx context.Context) (bool, error) {
		current, err := pods.Get(ctx, pod.Name, metav1.GetOptions{})
		if apierrors.IsNotFound(err) {
			return true, nil
		}
		if err != nil {
			return false, err
		}
		return current.UID != pod.UID, nil
	})
}

func (s *ContainerService) StopOwnerBrowser(ctx context.Context, owner, call uuid.UUID) error {
	pod, err := s.userPod(ctx, owner)
	if err != nil || pod == nil || pod.Labels[callLabel] != call.String() {
		return err
	}
	return s.deletePod(ctx, pod)
}

func (s *ContainerService) DeleteUserData(ctx context.Context, id uuid.UUID, account bool) error {
	return s.chatroomRepo.DeleteUserData(ctx, id, account, func() error {
		pod, err := s.userPod(ctx, id)
		if err != nil {
			return err
		}
		if pod != nil {
			if err := s.deletePod(ctx, pod); err != nil {
				return err
			}
		}
		claims := s.kubeClient.CoreV1().PersistentVolumeClaims(browserNamespace)
		claim, err := claims.Get(ctx, browserPVCName(id), metav1.GetOptions{})
		if apierrors.IsNotFound(err) {
			return nil
		}
		if err != nil {
			return err
		}
		if claim.Labels[userLabel] != id.String() {
			return ErrProfileUnavailable
		}
		err = claims.Delete(ctx, claim.Name, metav1.DeleteOptions{Preconditions: &metav1.Preconditions{UID: &claim.UID}})
		if err != nil && !apierrors.IsNotFound(err) {
			return fmt.Errorf("remove profile: %w", err)
		}
		return nil
	})
}

func (s *ContainerService) BeforeOwnerChange(ctx context.Context, owner, call uuid.UUID, room string, change repository.MembershipChange) error {
	if err := s.StopOwnerBrowser(ctx, owner, call); err != nil {
		return err
	}
	if change == repository.LeaveRoom {
		return nil
	}
	return s.livekit.SetBrowserInput(ctx, room, owner.String(), false)
}
