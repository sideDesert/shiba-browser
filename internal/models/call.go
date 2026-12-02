package models

import (
	"time"

	"github.com/google/uuid"
)

// Call represents a video call in a chatroom
type Call struct {
	ID          uuid.UUID  `json:"id"`
	ChatroomID  uuid.UUID  `json:"chatroom_id"`
	LiveKitRoom string     `json:"livekit_room"`
	StartedBy   uuid.UUID  `json:"started_by"`
	StartedAt   time.Time  `json:"started_at"`
	EndedAt     *time.Time `json:"ended_at,omitempty"`
	IsActive    bool       `json:"is_active"`

	// Populated on fetch
	Chatroom         *Chatroom          `json:"chatroom,omitempty"`
	StartedByUser    *User              `json:"started_by_user,omitempty"`
	Participants     []*CallParticipant `json:"participants,omitempty"`
	ParticipantCount int                `json:"participant_count,omitempty"`
	BrowserContainer *BrowserContainer  `json:"browser_container,omitempty"`
}

// CallParticipant represents a user in a call
type CallParticipant struct {
	ID       uuid.UUID  `json:"id"`
	CallID   uuid.UUID  `json:"call_id"`
	UserID   uuid.UUID  `json:"user_id"`
	JoinedAt time.Time  `json:"joined_at"`
	LeftAt   *time.Time `json:"left_at,omitempty"`
	IsMuted  bool       `json:"is_muted"`

	// Populated on fetch
	User *User `json:"user,omitempty"`
}

// BrowserContainer represents a shared browser streaming to a call
type BrowserContainer struct {
	ID           uuid.UUID  `json:"id"`
	CallID       uuid.UUID  `json:"call_id"`
	ContainerID  string     `json:"container_id"`
	LiveKitTrack string     `json:"livekit_track"`
	StartedBy    uuid.UUID  `json:"started_by"`
	StartedAt    time.Time  `json:"started_at"`
	StoppedAt    *time.Time `json:"stopped_at,omitempty"`
	IsActive     bool       `json:"is_active"`

	// Populated on fetch
	StartedByUser *User `json:"started_by_user,omitempty"`
}

// Response types for API

// StartCallResponse is returned when starting a new call
type StartCallResponse struct {
	Call  *Call  `json:"call"`
	Token string `json:"token"` // LiveKit JWT token for the user
}

// JoinCallResponse is returned when joining an existing call
type JoinCallResponse struct {
	Call  *Call  `json:"call"`
	Token string `json:"token"` // LiveKit JWT token for the user
}

// BrowserStatusResponse is returned for browser status queries
type BrowserStatusResponse struct {
	IsActive  bool              `json:"is_active"`
	Container *BrowserContainer `json:"container,omitempty"`
}

// TransferMasterInput is the request body for transferring master ownership
type TransferMasterInput struct {
	NewMasterID uuid.UUID `json:"new_master_id"`
}

// ReconciliationResult describes what happened when a master left
type ReconciliationResult struct {
	Action      string     `json:"action"` // "left", "transferred", "deleted"
	NewMasterID *uuid.UUID `json:"new_master_id,omitempty"`
}
