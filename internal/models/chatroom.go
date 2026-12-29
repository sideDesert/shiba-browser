package models

import (
	"encoding/json"
	"time"

	"github.com/google/uuid"
)

type MemberRole string

const (
	RoleMaster MemberRole = "master"
	RoleAdmin  MemberRole = "admin"
	RoleMember MemberRole = "member"
)

// Older rows use master for the admin referenced by the non-null master_id FK.
func (r MemberRole) MarshalJSON() ([]byte, error) {
	if r == RoleMaster {
		r = RoleAdmin
	}
	return json.Marshal(string(r))
}

type Chatroom struct {
	ID          uuid.UUID `json:"id"`
	Name        string    `json:"name"`
	Description *string   `json:"description,omitempty"`
	IconURL     *string   `json:"icon_url,omitempty"`
	InviteCode  string    `json:"-"`
	MasterID    uuid.UUID `json:"-"`
	CreatedAt   time.Time `json:"created_at"`
	UpdatedAt   time.Time `json:"updated_at"`

	// Populated on fetch
	Master              *User             `json:"-"`
	MemberCount         int               `json:"member_count,omitempty"`
	LiveKitRoom         *string           `json:"-"`
	PresenceUnavailable bool              `json:"presence_unavailable,omitempty"`
	ScreeningState      string            `json:"screening_state,omitempty"`
	ScreeningHostID     *uuid.UUID        `json:"screening_host_id,omitempty"`
	ScreeningViewers    *int              `json:"screening_viewers,omitempty"`
	MyRole              MemberRole        `json:"my_role,omitempty"`
	Members             []*ChatroomMember `json:"members,omitempty"`
}

type ChatroomMember struct {
	ID         uuid.UUID  `json:"id"`
	ChatroomID uuid.UUID  `json:"chatroom_id"`
	UserID     uuid.UUID  `json:"user_id"`
	Role       MemberRole `json:"role"`
	IsBanned   bool       `json:"is_banned"`
	JoinedAt   time.Time  `json:"joined_at"`

	// Populated on fetch
	User *User `json:"user,omitempty"`
}

type CreateChatroomInput struct {
	Name        string  `json:"name"`
	Description *string `json:"description,omitempty"`
	IconURL     *string `json:"icon_url,omitempty"`
}

type UpdateChatroomInput struct {
	Name        *string `json:"name,omitempty"`
	Description *string `json:"description,omitempty"`
	IconURL     *string `json:"icon_url,omitempty"`
}

type UpdateMemberRoleInput struct {
	Role MemberRole `json:"role"`
}

func (r MemberRole) IsValid() bool {
	switch r {
	case RoleMaster, RoleAdmin, RoleMember:
		return true
	}
	return false
}

func (r MemberRole) CanManageMembers() bool {
	return r == RoleMaster || r == RoleAdmin
}

func (r MemberRole) CanUpdateChatroom() bool {
	return r == RoleMaster || r == RoleAdmin
}

func (r MemberRole) CanDeleteChatroom() bool {
	return r == RoleMaster || r == RoleAdmin
}

func (r MemberRole) CanStartCall() bool {
	return r.IsValid()
}

func (r MemberRole) CanEndCall() bool {
	return r == RoleMaster || r == RoleAdmin
}

func (r MemberRole) CanControlBrowser() bool {
	return r.IsValid()
}
