package service

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	corev1 "k8s.io/api/core/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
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
	ErrCannotControlBrowser          = errors.New("only the chatroom master can control the browser")
	ErrContainerStartFailed          = errors.New("failed to start browser container")
	ErrBrowserPodCreationFailed      = errors.New("failed to create browser pod")
)

const browserNamespace = "shiba-browser"

func browserPodName(callID uuid.UUID) string {
	return "browser-" + callID.String()
}

type ContainerService struct {
	callRepo     *repository.CallRepository
	chatroomRepo *repository.ChatroomRepository
	livekit      *livekit.Client
	browserImage string

	kubeClient kubernetes.Interface
}

func NewContainerService(
	callRepo *repository.CallRepository,
	chatroomRepo *repository.ChatroomRepository,
	livekitClient *livekit.Client,
	kubeClient kubernetes.Interface,
	browserImage string,
) *ContainerService {
	return &ContainerService{
		callRepo:     callRepo,
		chatroomRepo: chatroomRepo,
		livekit:      livekitClient,
		browserImage: browserImage,
		kubeClient:   kubeClient,
	}
}

// StartBrowser starts a browser container for a call (master only)
func (s *ContainerService) StartBrowser(ctx context.Context, callID, userID uuid.UUID) (*models.BrowserContainer, error) {
	call, err := s.callRepo.GetActiveByID(ctx, callID)
	if err != nil {
		return nil, err
	}

	// Check user is chatroom master
	member, err := s.chatroomRepo.GetMember(ctx, call.ChatroomID, userID)
	if err != nil {
		if errors.Is(err, repository.ErrMemberNotFound) {
			return nil, ErrNotChatroomMember
		}
		return nil, err
	}

	if !member.Role.CanControlBrowser() {
		return nil, ErrCannotControlBrowser
	}

	// Get chatroom to find the master identity for input control
	chatroom, err := s.chatroomRepo.GetByID(ctx, call.ChatroomID)
	if err != nil {
		return nil, fmt.Errorf("failed to get chatroom: %w", err)
	}

	// Generate browser identity and token
	// TODO: Pass group chat name
	browserIdentity := fmt.Sprintf("browser-%s-%s", chatroom.Name, uuid.New().String()[:6])
	browserToken, err := s.livekit.GenerateBrowserPublishToken(call.LiveKitRoom, browserIdentity)
	if err != nil {
		return nil, fmt.Errorf("failed to generate browser token: %w", err)
	}
	inputToken, err := s.livekit.GenerateBrowserInputToken(call.LiveKitRoom, "input-"+browserIdentity)
	if err != nil {
		return nil, fmt.Errorf("failed to generate browser input token: %w", err)
	}

	pods := s.kubeClient.CoreV1().Pods(browserNamespace)
	pod := &corev1.Pod{
		ObjectMeta: metav1.ObjectMeta{
			Name: browserPodName(callID),
		},
		Spec: corev1.PodSpec{
			RestartPolicy:                corev1.RestartPolicyNever,
			AutomountServiceAccountToken: new(bool),
			Containers: []corev1.Container{
				{
					Name:            "shiba-browser",
					Image:           s.browserImage,
					ImagePullPolicy: corev1.PullIfNotPresent,
					Env: []corev1.EnvVar{
						{Name: "LIVEKIT_URL", Value: s.livekit.GetURL()},
						{Name: "LIVEKIT_TOKEN", Value: browserToken},
						{Name: "LIVEKIT_INPUT_TOKEN", Value: inputToken},
						{Name: "ROOM_NAME", Value: call.LiveKitRoom},
						{Name: "PARTICIPANT_IDENTITY", Value: browserIdentity},
						{Name: "MASTER_IDENTITY", Value: chatroom.MasterID.String()},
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

	// The call may have ended while Kubernetes was creating the browser.
	if _, err := s.callRepo.GetActiveByID(ctx, callID); err != nil {
		uid := created.UID
		deleteErr := pods.Delete(ctx, created.Name, metav1.DeleteOptions{
			Preconditions: &metav1.Preconditions{UID: &uid},
		})
		if deleteErr != nil && !apierrors.IsNotFound(deleteErr) {
			return nil, errors.Join(err, fmt.Errorf("delete browser pod %s: %w", created.Name, deleteErr))
		}
		return nil, err
	}

	return browserFromPod(callID, created), nil
}

// StopBrowser stops the browser container for a call (master only)
func (s *ContainerService) StopBrowser(ctx context.Context, callID, userID uuid.UUID) error {
	// Get call
	call, err := s.callRepo.GetActiveByID(ctx, callID)
	if err != nil {
		return err
	}

	// Check user is chatroom master
	member, err := s.chatroomRepo.GetMember(ctx, call.ChatroomID, userID)
	if err != nil {
		if errors.Is(err, repository.ErrMemberNotFound) {
			return ErrNotChatroomMember
		}
		return err
	}

	if !member.Role.CanControlBrowser() {
		return ErrCannotControlBrowser
	}

	return s.StopBrowserInternal(ctx, callID)
}

// StopBrowserInternal stops the browser container without permission checks (for cleanup)
func (s *ContainerService) StopBrowserInternal(ctx context.Context, callID uuid.UUID) error {
	name := browserPodName(callID)
	err := s.kubeClient.CoreV1().Pods(browserNamespace).Delete(ctx, name, metav1.DeleteOptions{})
	if err != nil && !apierrors.IsNotFound(err) {
		return fmt.Errorf("delete browser pod %s: %w", name, err)
	}
	return nil
}

// GetBrowserStatus returns the current browser status for a call
func (s *ContainerService) GetBrowserStatus(ctx context.Context, callID, userID uuid.UUID) (*models.BrowserStatusResponse, error) {
	// Get call
	call, err := s.callRepo.GetActiveByID(ctx, callID)
	if err != nil {
		return nil, err
	}

	// Check user is chatroom member
	_, err = s.chatroomRepo.GetMember(ctx, call.ChatroomID, userID)
	if err != nil {
		if errors.Is(err, repository.ErrMemberNotFound) {
			return nil, ErrNotChatroomMember
		}
		return nil, err
	}

	browser, err := s.getBrowser(ctx, callID)
	if err != nil {
		return nil, err
	}
	return &models.BrowserStatusResponse{
		IsActive:  browser != nil && (browser.Phase == string(corev1.PodPending) || browser.Phase == string(corev1.PodRunning)),
		Container: browser,
	}, nil
}

func (s *ContainerService) getBrowser(ctx context.Context, callID uuid.UUID) (*models.BrowserContainer, error) {
	pod, err := s.kubeClient.CoreV1().Pods(browserNamespace).Get(ctx, browserPodName(callID), metav1.GetOptions{})
	if apierrors.IsNotFound(err) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("get browser pod: %w", err)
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
