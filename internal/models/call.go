package models

import (
	"time"

	"github.com/google/uuid"
)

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
	BrowserRevision  string             `json:"browser_revision,omitempty"`
	BrowserContainer *BrowserContainer  `json:"browser_container,omitempty"`
}

type CallParticipant struct {
	BrowserRevision string     `json:"-"`
	ID              uuid.UUID  `json:"id"`
	CallID          uuid.UUID  `json:"call_id"`
	UserID          uuid.UUID  `json:"user_id"`
	JoinedAt        time.Time  `json:"joined_at"`
	LeftAt          *time.Time `json:"left_at,omitempty"`
	IsMuted         bool       `json:"is_muted"`
	User            *User      `json:"user,omitempty"`
}

type BrowserContainer struct {
	ChatroomID         uuid.UUID `json:"-"`
	CallID             uuid.UUID `json:"call_id"`
	PodName            string    `json:"pod_name"`
	AttemptID          string    `json:"attempt_id,omitempty"`
	ProfileUnavailable bool      `json:"profile_unavailable,omitempty"`
	Phase              string    `json:"phase"`
}

type StartCallResponse struct {
	Call  *Call  `json:"call"`
	Token string `json:"token"` // LiveKit JWT token for the user
}

type JoinCallResponse struct {
	Call  *Call  `json:"call"`
	Token string `json:"token"` // LiveKit JWT token for the user
}

type BrowserStatusResponse struct {
	ChatroomID *uuid.UUID        `json:"chatroom_id,omitempty"`
	IsActive   bool              `json:"is_active"`
	Container  *BrowserContainer `json:"container,omitempty"`
}

type TransferMasterInput struct {
	NewMasterID uuid.UUID `json:"new_master_id"`
}

type ReconciliationResult struct {
	Action      string     `json:"action"` // "left", "transferred", "deleted"
	NewMasterID *uuid.UUID `json:"new_master_id,omitempty"`
}
