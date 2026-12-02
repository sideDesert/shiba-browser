package service

import (
	"context"
	"errors"
	"fmt"
	"sync"

	dockerclient "github.com/docker/go-sdk/client"
	"github.com/docker/go-sdk/container"
	"github.com/google/uuid"

	"shiba/internal/livekit"
	"shiba/internal/models"
	"shiba/internal/repository"
)

var (
	ErrCannotControlBrowser = errors.New("only the chatroom master can control the browser")
	ErrContainerStartFailed = errors.New("failed to start browser container")
)

// ContainerHandle holds a reference to a running container
type ContainerHandle struct {
	ID        string
	Container *container.Container
}

type ContainerService struct {
	callRepo     *repository.CallRepository
	chatroomRepo *repository.ChatroomRepository
	livekit      *livekit.Client
	dockerClient dockerclient.SDKClient
	browserImage string

	// Track running containers for cleanup
	mu         sync.RWMutex
	containers map[string]*ContainerHandle // callID -> container
}

func NewContainerService(
	callRepo *repository.CallRepository,
	chatroomRepo *repository.ChatroomRepository,
	livekitClient *livekit.Client,
	dockerClient dockerclient.SDKClient,
	browserImage string,
) *ContainerService {
	return &ContainerService{
		callRepo:     callRepo,
		chatroomRepo: chatroomRepo,
		livekit:      livekitClient,
		dockerClient: dockerClient,
		browserImage: browserImage,
		containers:   make(map[string]*ContainerHandle),
	}
}

// StartBrowser starts a browser container for a call (master only)
func (s *ContainerService) StartBrowser(ctx context.Context, callID, userID uuid.UUID) (*models.BrowserContainer, error) {
	// Get call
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

	// Check no active browser exists
	_, err = s.callRepo.GetActiveBrowserContainer(ctx, callID)
	if err == nil {
		return nil, repository.ErrBrowserAlreadyActive
	}
	if !errors.Is(err, repository.ErrBrowserNotActive) {
		return nil, err
	}

	// Get chatroom to find the master identity for input control
	chatroom, err := s.chatroomRepo.GetByID(ctx, call.ChatroomID)
	if err != nil {
		return nil, fmt.Errorf("failed to get chatroom: %w", err)
	}

	// Generate browser identity and token
	browserIdentity := fmt.Sprintf("browser-%s", uuid.New().String()[:8])
	browserToken, err := s.livekit.GenerateBrowserPublishToken(call.LiveKitRoom, browserIdentity)
	if err != nil {
		return nil, fmt.Errorf("failed to generate browser token: %w", err)
	}

	// Start Docker container with master identity for input validation
	ctr, err := container.Run(ctx,
		container.WithImage(s.browserImage),
		container.WithEnv(map[string]string{
			"LIVEKIT_URL":          s.livekit.GetURL(),
			"LIVEKIT_TOKEN":        browserToken,
			"ROOM_NAME":            call.LiveKitRoom,
			"PARTICIPANT_IDENTITY": browserIdentity,
			"MASTER_IDENTITY":      chatroom.MasterID.String(), // For input validation
		}),
	)
	if err != nil {
		return nil, fmt.Errorf("%w: %v", ErrContainerStartFailed, err)
	}

	containerID := ctr.ID()

	// Create browser container record
	bc := &models.BrowserContainer{
		CallID:       callID,
		ContainerID:  containerID,
		LiveKitTrack: browserIdentity, // The identity is used to identify the track
		StartedBy:    userID,
	}

	err = s.callRepo.CreateBrowserContainer(ctx, bc)
	if err != nil {
		// Clean up container on database error
		container.Terminate(ctr)
		return nil, err
	}

	// Track the container for cleanup
	s.mu.Lock()
	s.containers[callID.String()] = &ContainerHandle{
		ID:        containerID,
		Container: ctr,
	}
	s.mu.Unlock()

	return bc, nil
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
	// Get the browser container record
	bc, err := s.callRepo.GetActiveBrowserContainer(ctx, callID)
	if err != nil {
		if errors.Is(err, repository.ErrBrowserNotActive) {
			return nil // No browser to stop
		}
		return err
	}

	// Stop container in database
	err = s.callRepo.StopBrowserContainer(ctx, callID)
	if err != nil && !errors.Is(err, repository.ErrBrowserNotActive) {
		return err
	}

	// Stop the actual Docker container
	s.mu.Lock()
	handle, exists := s.containers[callID.String()]
	if exists {
		delete(s.containers, callID.String())
	}
	s.mu.Unlock()

	if exists && handle.Container != nil {
		container.Terminate(handle.Container)
	} else {
		// Container not tracked, try to stop by ID
		s.stopContainerByID(ctx, bc.ContainerID)
	}

	return nil
}

// stopContainerByID attempts to stop a container by its Docker ID
func (s *ContainerService) stopContainerByID(ctx context.Context, containerID string) {
	// Try to get a container handle from the Docker ID
	if s.dockerClient != nil {
		ctr, err := container.FromID(ctx, s.dockerClient, containerID)
		if err == nil && ctr != nil {
			container.Terminate(ctr)
		}
	}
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

	bc, err := s.callRepo.GetActiveBrowserContainer(ctx, callID)
	if err != nil {
		if errors.Is(err, repository.ErrBrowserNotActive) {
			return &models.BrowserStatusResponse{
				IsActive:  false,
				Container: nil,
			}, nil
		}
		return nil, err
	}

	return &models.BrowserStatusResponse{
		IsActive:  true,
		Container: bc,
	}, nil
}

// CleanupAllContainers stops all tracked containers (for graceful shutdown)
func (s *ContainerService) CleanupAllContainers() {
	s.mu.Lock()
	defer s.mu.Unlock()

	for callID, handle := range s.containers {
		if handle.Container != nil {
			container.Terminate(handle.Container)
		}
		delete(s.containers, callID)
	}
}

// CleanupCallContainers stops containers for a specific call (when call ends)
func (s *ContainerService) CleanupCallContainers(ctx context.Context, callID uuid.UUID) error {
	return s.StopBrowserInternal(ctx, callID)
}
