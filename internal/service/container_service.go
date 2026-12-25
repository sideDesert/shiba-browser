package service

import (
	"context"
	"errors"
	"fmt"
	"os"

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
	ErrCannotControlBrowser          = errors.New("only an admin can control their own browser")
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

func (s *ContainerService) StartBrowser(ctx context.Context, callID, userID uuid.UUID) (*models.BrowserContainer, error) {
	var browser *models.BrowserContainer
	err := s.chatroomRepo.WithBrowserOwner(ctx, userID, callID, func(room string) error {
		current, err := s.podForCall(ctx, callID)
		if err != nil {
			return err
		}
		switch browserSlotState(current) {
		case slotTerminating, slotFinishedDeleting:
			return ErrProfileUnavailable
		case slotOccupied:
			return ErrBrowserAlreadyActive
		case slotFinished:
			if err := s.deletePod(ctx, current); err != nil {
				return err
			}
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
	return browser, err
}

func (s *ContainerService) launch(ctx context.Context, userID, callID uuid.UUID, room string) (*models.BrowserContainer, error) {
	existing, err := s.userPod(ctx, userID)
	if err != nil {
		return nil, err
	}
	switch browserSlotState(existing) {
	case slotFinished, slotFinishedDeleting:
		// A personal profile can be reused once the old terminal pod has disappeared.
		if err := s.deletePod(ctx, existing); err != nil {
			return nil, err
		}
	case slotTerminating:
		return nil, ErrProfileUnavailable
	case slotOccupied:
		if existing.Labels[callLabel] != callID.String() {
			return nil, ErrBrowserInUse
		}
		return nil, ErrBrowserAlreadyActive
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
					// Reserve the full playback budget so the scheduler cannot pack two
					// browsers onto a worker with only 2.25 GiB of allocatable memory.
					Resources: corev1.ResourceRequirements{
						Requests: corev1.ResourceList{corev1.ResourceCPU: resource.MustParse("250m"), corev1.ResourceMemory: resource.MustParse("1792Mi")},
						Limits:   corev1.ResourceList{corev1.ResourceCPU: resource.MustParse("1500m"), corev1.ResourceMemory: resource.MustParse("1792Mi")},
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
		return nil, fmt.Errorf("%w: %w", ErrContainerStartFailed, err)
	}

	// Create credentials only after Kubernetes assigns a UID, so garbage collection
	// removes them with this exact Pod even if its name is reused.
	_, err = s.kubeClient.CoreV1().Secrets(browserNamespace).Create(ctx, &corev1.Secret{
		ObjectMeta: metav1.ObjectMeta{Name: credentials, OwnerReferences: []metav1.OwnerReference{{APIVersion: "v1", Kind: "Pod", Name: created.Name, UID: created.UID}}},
		Immutable:  new(true), StringData: map[string]string{"publish": browserToken, "input": inputToken},
	}, metav1.CreateOptions{})
	if err != nil {
		return nil, errors.Join(ErrContainerStartFailed, err, s.deletePod(context.WithoutCancel(ctx), created))
	}
	return browserFromPod(callID, created), nil
}

func tokenRef(name, key string) *corev1.EnvVarSource {
	return &corev1.EnvVarSource{SecretKeyRef: &corev1.SecretKeySelector{LocalObjectReference: corev1.LocalObjectReference{Name: name}, Key: key}}
}

func (s *ContainerService) StopBrowser(ctx context.Context, callID, userID uuid.UUID) error {
	call, err := s.callRepo.GetActiveByID(ctx, callID)
	if err != nil {
		return err
	}

	member, err := s.chatroomRepo.GetMember(ctx, call.ChatroomID, userID)
	if err != nil {
		if errors.Is(err, repository.ErrMemberNotFound) {
			return ErrNotChatroomMember
		}
		return err
	}

	if member.IsBanned || !member.Role.CanControlBrowser() {
		return ErrCannotControlBrowser
	}

	pod, err := s.podForCall(ctx, callID)
	if err != nil || pod == nil {
		return err
	}
	if pod.Labels[userLabel] != userID.String() {
		return ErrCannotControlBrowser
	}
	return s.deletePod(ctx, pod)
}

// StopBrowserInternal stops the browser container without permission checks (for cleanup)
func (s *ContainerService) StopBrowserInternal(ctx context.Context, callID uuid.UUID) error {
	pod, err := s.podForCall(ctx, callID)
	if err != nil || pod == nil {
		return err
	}
	return s.deletePod(ctx, pod)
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
	return browserStatus(browser), nil
}

func (s *ContainerService) getBrowser(ctx context.Context, callID uuid.UUID) (*models.BrowserContainer, error) {
	pod, err := s.podForCall(ctx, callID)
	if err != nil || pod == nil {
		return nil, err
	}
	return browserFromPod(callID, pod), nil
}

func browserFromPod(callID uuid.UUID, pod *corev1.Pod) *models.BrowserContainer {
	phase := string(pod.Status.Phase)
	if pod.DeletionTimestamp != nil {
		phase = "Terminating"
	} else if phase == "" {
		phase = string(corev1.PodPending)
	}
	return &models.BrowserContainer{
		CallID:  callID,
		PodName: pod.Name,
		Phase:   phase,
	}
}
