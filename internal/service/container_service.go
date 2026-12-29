package service

import (
	"context"
	"errors"
	"fmt"
	"os"
	"strings"
	"time"

	"github.com/google/uuid"
	corev1 "k8s.io/api/core/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	"k8s.io/apimachinery/pkg/api/resource"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes"

	"shiba/internal/livekit"
	"shiba/internal/models"
	"shiba/internal/repository"
)

var (
	ErrContainerConfigCreationFailed = errors.New("could not create in cluster config")
	ErrContainerCreationFailed       = errors.New("could not create a new container")
	ErrBrowserAlreadyActive          = errors.New("browser already active in call")
	ErrBrowserChanged                = errors.New("browser changed or closed")
	ErrCannotControlBrowser          = errors.New("you can only control your own browser")
	ErrContainerStartFailed          = errors.New("failed to start browser container")
	ErrBrowserPodCreationFailed      = errors.New("failed to create browser pod")
)

const browserNamespace = "shiba-browser"

func browserPodName(userID uuid.UUID) string {
	return "browser-" + userID.String()
}

type ContainerService struct {
	callRepo     *repository.CallRepository
	chatroomRepo *repository.ChatroomRepository
	livekit      *livekit.Client
	browserImage string

	profileMode corev1.PersistentVolumeAccessMode
	kubeClient  kubernetes.Interface
}

func NewContainerService(
	callRepo *repository.CallRepository,
	chatroomRepo *repository.ChatroomRepository,
	livekitClient *livekit.Client,
	kubeClient kubernetes.Interface,
	browserImage string,
) *ContainerService {
	mode := corev1.ReadWriteOncePod
	if os.Getenv("BROWSER_PROFILE_MODE") == "ReadWriteOnce" {
		mode = corev1.ReadWriteOnce
	}
	return &ContainerService{
		profileMode:  mode,
		callRepo:     callRepo,
		chatroomRepo: chatroomRepo,
		livekit:      livekitClient,
		browserImage: browserImage,
		kubeClient:   kubeClient,
	}
}

type browserSlot uint8

const (
	slotFree browserSlot = iota
	slotOccupied
	slotFinished
	slotTerminating
	slotFinishedDeleting
)

func browserSlotState(pod *corev1.Pod) browserSlot {
	if pod == nil {
		return slotFree
	}
	finished := pod.Status.Phase == corev1.PodFailed || pod.Status.Phase == corev1.PodSucceeded
	switch {
	case finished && pod.DeletionTimestamp != nil:
		return slotFinishedDeleting
	case pod.DeletionTimestamp != nil:
		return slotTerminating
	case finished:
		return slotFinished
	default:
		return slotOccupied
	}
}

func (s *ContainerService) StartBrowser(ctx context.Context, callID, userID uuid.UUID, revision string) (*models.BrowserContainer, error) {
	var browser *models.BrowserContainer
	roomID, err := s.chatroomRepo.WithBrowserOwner(ctx, userID, callID, revision, func(room string) error {
		current, err := s.podForCall(ctx, callID)
		if err != nil {
			return err
		}
		if err := s.prepareSlot(ctx, current, callID); err != nil {
			return err
		}
		if err := s.livekit.SetBrowserInput(ctx, room, userID.String(), true); err != nil {
			return err
		}
		browser, err = s.launch(ctx, userID, callID, room)
		return err
	})
	if errors.Is(err, repository.ErrInsufficientRole) {
		return nil, ErrCannotControlBrowser
	}
	if err == nil {
		browser.ChatroomID = roomID
	}
	return browser, err
}

func (s *ContainerService) launch(ctx context.Context, userID, callID uuid.UUID, room string) (*models.BrowserContainer, error) {
	existing, err := s.userPod(ctx, userID)
	if err != nil {
		return nil, err
	}
	if err := s.prepareSlot(ctx, existing, callID); err != nil {
		return nil, err
	}
	if err := s.CreateUserPVCIfMissing(ctx, userID); err != nil {
		return nil, err
	}
	browserIdentity := browserPodName(userID) + "-" + uuid.NewString()
	credentials := "tokens-" + browserIdentity
	browserToken, err := s.livekit.GenerateBrowserPublishToken(room, browserIdentity)
	if err != nil {
		return nil, fmt.Errorf("failed to generate browser token: %w", err)
	}
	inputToken, err := s.livekit.GenerateBrowserInputToken(room, "input-"+browserIdentity)
	if err != nil {
		return nil, fmt.Errorf("failed to generate browser input token: %w", err)
	}

	pods := s.kubeClient.CoreV1().Pods(browserNamespace)
	pod := &corev1.Pod{
		ObjectMeta: metav1.ObjectMeta{
			Name:   browserPodName(userID),
			Labels: map[string]string{userLabel: userID.String(), callLabel: callID.String()},
		},
		Spec: corev1.PodSpec{
			RestartPolicy:                corev1.RestartPolicyNever,
			AutomountServiceAccountToken: new(false),
			EnableServiceLinks:           new(false),
			SecurityContext: &corev1.PodSecurityContext{
				RunAsNonRoot: new(true),
				RunAsUser:    new(int64(1000)),
				RunAsGroup:   new(int64(1000)),
				FSGroup:      new(int64(1000)),
				// The same UID/GID owns this private profile on every launch.
				// Keep first-mount setup without rewalking a matching volume.
				FSGroupChangePolicy: new(corev1.FSGroupChangeOnRootMismatch),
			},
			Volumes: []corev1.Volume{{
				Name: "profile",
				VolumeSource: corev1.VolumeSource{
					PersistentVolumeClaim: &corev1.PersistentVolumeClaimVolumeSource{ClaimName: browserPVCName(userID)},
				},
			}},
			Containers: []corev1.Container{
				{
					Name:            "shiba-browser",
					Image:           s.browserImage,
					ImagePullPolicy: corev1.PullIfNotPresent,
					SecurityContext: &corev1.SecurityContext{
						AllowPrivilegeEscalation: new(false),
						Capabilities:             &corev1.Capabilities{Drop: []corev1.Capability{"ALL"}},
					},
					VolumeMounts: []corev1.VolumeMount{{Name: "profile", MountPath: "/data"}},
					// Reserve playback memory, but allow CPU bursts when other browsers are idle.
					Resources: corev1.ResourceRequirements{
						Requests: corev1.ResourceList{corev1.ResourceCPU: resource.MustParse("250m"), corev1.ResourceMemory: resource.MustParse("1792Mi")},
						Limits:   corev1.ResourceList{corev1.ResourceCPU: resource.MustParse("3"), corev1.ResourceMemory: resource.MustParse("1792Mi")},
					},
					Env: []corev1.EnvVar{
						{Name: "LIVEKIT_URL", Value: s.livekit.GetURL()},
						{Name: "LIVEKIT_TOKEN", ValueFrom: tokenRef(credentials, "publish")},
						{Name: "LIVEKIT_INPUT_TOKEN", ValueFrom: tokenRef(credentials, "input")},
						{Name: "ROOM_NAME", Value: room},
						{Name: "PARTICIPANT_IDENTITY", Value: browserIdentity},
						{Name: "MASTER_IDENTITY", Value: userID.String()},
					},
				},
			},
		},
	}
	created, err := pods.Create(ctx, pod, metav1.CreateOptions{})
	if apierrors.IsAlreadyExists(err) {
		return nil, ErrBrowserAlreadyActive
	}
	if err != nil {
		return nil, s.rollbackLaunch(ctx, userID, browserIdentity, nil, err)
	}

	// Create credentials only after Kubernetes assigns a UID, so garbage collection
	// removes them with this exact Pod even if its name is reused.
	_, err = s.kubeClient.CoreV1().Secrets(browserNamespace).Create(ctx, &corev1.Secret{
		ObjectMeta: metav1.ObjectMeta{Name: credentials, OwnerReferences: []metav1.OwnerReference{{APIVersion: "v1", Kind: "Pod", Name: created.Name, UID: created.UID}}},
		Immutable:  new(true), StringData: map[string]string{"publish": browserToken, "input": inputToken},
	}, metav1.CreateOptions{})
	if err != nil {
		return nil, s.rollbackLaunch(ctx, userID, browserIdentity, created, err)
	}
	return browserFromPod(callID, created), nil
}

func tokenRef(name, key string) *corev1.EnvVarSource {
	return &corev1.EnvVarSource{SecretKeyRef: &corev1.SecretKeySelector{LocalObjectReference: corev1.LocalObjectReference{Name: name}, Key: key}}
}

func (s *ContainerService) StopBrowser(ctx context.Context, callID, userID uuid.UUID) error {
	return s.StopBrowserAttempt(ctx, callID, userID, "")
}

// The caller can bind Stop to the exact worker it saw. Pod names and owners
// survive restarts, while the publisher identity is unique to one launch.
func (s *ContainerService) StopBrowserAttempt(ctx context.Context, callID, userID uuid.UUID, attempt string) error {
	// Serialize the observation of an empty slot with launches on all replicas.
	// Otherwise Stop can succeed while a slow Start is still creating the pod.
	err := s.chatroomRepo.WithBrowserStop(ctx, userID, callID, func(string) error {
		pod, err := s.podForCall(ctx, callID)
		if err != nil {
			return err
		}
		if pod == nil {
			if attempt != "" {
				return ErrBrowserChanged
			}
			return nil
		}
		if pod.Labels[userLabel] != userID.String() || pod.Name != browserPodName(userID) {
			return ErrCannotControlBrowser
		}
		if attempt != "" && attempt != browserAttemptID(pod) {
			return ErrBrowserChanged
		}
		if pod.DeletionTimestamp != nil {
			return nil
		}
		// Kubernetes accepts deletion by UID. The profile stays occupied until
		// deletion finishes, independently of the HTTP request deadline.
		return s.requestPodDeletion(ctx, pod)
	})
	if errors.Is(err, repository.ErrInsufficientRole) {
		return ErrCannotControlBrowser
	}
	return err
}

// Call shutdown already checks for a racing launch again after EndCall.
// Request graceful deletion once, without blocking EndCall on profile flush.
func (s *ContainerService) StopBrowserInternal(ctx context.Context, callID uuid.UUID) error {
	pod, err := s.podForCall(ctx, callID)
	if err != nil || pod == nil || pod.DeletionTimestamp != nil {
		return err
	}
	return s.requestPodDeletion(ctx, pod)
}

func (s *ContainerService) podForCall(ctx context.Context, callID uuid.UUID) (*corev1.Pod, error) {
	pods, err := s.kubeClient.CoreV1().Pods(browserNamespace).List(ctx, metav1.ListOptions{LabelSelector: callLabel + "=" + callID.String()})
	if err != nil || len(pods.Items) == 0 {
		return nil, err
	}
	if len(pods.Items) > 1 {
		return nil, ErrProfileUnavailable
	}
	return &pods.Items[0], nil
}

func (s *ContainerService) GetBrowserStatus(ctx context.Context, callID, userID uuid.UUID) (*models.BrowserStatusResponse, error) {
	call, err := s.callRepo.GetActiveByID(ctx, callID)
	if err != nil {
		return nil, err
	}

	member, err := s.chatroomRepo.IsMember(ctx, call.ChatroomID, userID)
	if err != nil {
		return nil, err
	}
	if !member {
		return nil, ErrNotChatroomMember
	}

	browser, err := s.getBrowser(ctx, callID)
	if err != nil {
		return nil, err
	}
	status := browserStatus(browser)
	status.ChatroomID = &call.ChatroomID
	return status, nil
}

func (s *ContainerService) getBrowser(ctx context.Context, callID uuid.UUID) (*models.BrowserContainer, error) {
	pod, err := s.podForCall(ctx, callID)
	if err != nil || pod == nil {
		return nil, err
	}
	return browserFromPod(callID, pod), nil
}

func browserAttemptID(pod *corev1.Pod) string {
	return strings.TrimPrefix(browserAttempt(pod), pod.Name+"-")
}

func browserFromPod(callID uuid.UUID, pod *corev1.Pod) *models.BrowserContainer {
	phase := string(pod.Status.Phase)
	if pod.DeletionTimestamp != nil {
		phase = "Terminating"
	} else if pod.Status.Phase == corev1.PodPending {
		phase = pendingPhase(pod, time.Now())
	} else if phase == "" {
		phase = string(corev1.PodPending)
	}
	browser := &models.BrowserContainer{
		CallID:    callID,
		PodName:   pod.Name,
		AttemptID: browserAttemptID(pod),
		Phase:     phase,
	}
	// Only expose the worker's fixed failure signal. Termination messages
	// may otherwise contain private details and must stay out of responses.
	if phase == string(corev1.PodFailed) {
		for _, c := range pod.Status.ContainerStatuses {
			end := c.State.Terminated
			if c.Name == "shiba-browser" && end != nil && end.ExitCode == 1 && end.Message == "shiba:profile_unavailable" {
				browser.ProfileUnavailable = true
			}
		}
	}
	return browser
}
