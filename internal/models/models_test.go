package models

import (
	"testing"
	"time"

	"github.com/google/uuid"
)

// User tests

func TestUser_Fields(t *testing.T) {
	now := time.Now()
	avatarURL := "https://example.com/avatar.jpg"

	user := User{
		ID:          uuid.New(),
		GoogleID:    "google-123",
		Email:       "test@example.com",
		DisplayName: "Test User",
		AvatarURL:   &avatarURL,
		CreatedAt:   now,
		UpdatedAt:   now,
	}

	if user.GoogleID != "google-123" {
		t.Errorf("expected GoogleID 'google-123', got %s", user.GoogleID)
	}

	if user.Email != "test@example.com" {
		t.Errorf("expected Email 'test@example.com', got %s", user.Email)
	}

	if user.DisplayName != "Test User" {
		t.Errorf("expected DisplayName 'Test User', got %s", user.DisplayName)
	}

	if user.AvatarURL == nil || *user.AvatarURL != avatarURL {
		t.Error("unexpected AvatarURL value")
	}
}

func TestUserUpdate_Fields(t *testing.T) {
	displayName := "New Name"
	avatarURL := "https://example.com/new-avatar.jpg"

	update := UserUpdate{
		DisplayName: &displayName,
		AvatarURL:   &avatarURL,
	}

	if update.DisplayName == nil || *update.DisplayName != displayName {
		t.Error("unexpected DisplayName value")
	}

	if update.AvatarURL == nil || *update.AvatarURL != avatarURL {
		t.Error("unexpected AvatarURL value")
	}
}

// MemberRole tests

func TestMemberRole_IsValid(t *testing.T) {
	tests := []struct {
		role     MemberRole
		expected bool
	}{
		{RoleMaster, true},
		{RoleAdmin, true},
		{RoleMember, true},
		{MemberRole("invalid"), false},
		{MemberRole(""), false},
	}

	for _, tt := range tests {
		t.Run(string(tt.role), func(t *testing.T) {
			got := tt.role.IsValid()
			if got != tt.expected {
				t.Errorf("IsValid() for %q: expected %v, got %v", tt.role, tt.expected, got)
			}
		})
	}
}

func TestMemberRole_CanManageMembers(t *testing.T) {
	tests := []struct {
		role     MemberRole
		expected bool
	}{
		{RoleMaster, true},
		{RoleAdmin, true},
		{RoleMember, false},
	}

	for _, tt := range tests {
		t.Run(string(tt.role), func(t *testing.T) {
			got := tt.role.CanManageMembers()
			if got != tt.expected {
				t.Errorf("CanManageMembers() for %q: expected %v, got %v", tt.role, tt.expected, got)
			}
		})
	}
}

func TestMemberRole_CanUpdateChatroom(t *testing.T) {
	tests := []struct {
		role     MemberRole
		expected bool
	}{
		{RoleMaster, true},
		{RoleAdmin, true},
		{RoleMember, false},
	}

	for _, tt := range tests {
		t.Run(string(tt.role), func(t *testing.T) {
			got := tt.role.CanUpdateChatroom()
			if got != tt.expected {
				t.Errorf("CanUpdateChatroom() for %q: expected %v, got %v", tt.role, tt.expected, got)
			}
		})
	}
}

func TestMemberRole_CanDeleteChatroom(t *testing.T) {
	tests := []struct {
		role     MemberRole
		expected bool
	}{
		{RoleMaster, true},
		{RoleAdmin, false},
		{RoleMember, false},
	}

	for _, tt := range tests {
		t.Run(string(tt.role), func(t *testing.T) {
			got := tt.role.CanDeleteChatroom()
			if got != tt.expected {
				t.Errorf("CanDeleteChatroom() for %q: expected %v, got %v", tt.role, tt.expected, got)
			}
		})
	}
}

func TestMemberRole_CanStartCall(t *testing.T) {
	tests := []struct {
		role     MemberRole
		expected bool
	}{
		{RoleMaster, true},
		{RoleAdmin, true},
		{RoleMember, false},
	}

	for _, tt := range tests {
		t.Run(string(tt.role), func(t *testing.T) {
			got := tt.role.CanStartCall()
			if got != tt.expected {
				t.Errorf("CanStartCall() for %q: expected %v, got %v", tt.role, tt.expected, got)
			}
		})
	}
}

func TestMemberRole_CanControlBrowser(t *testing.T) {
	tests := []struct {
		role     MemberRole
		expected bool
	}{
		{RoleMaster, true},
		{RoleAdmin, false},
		{RoleMember, false},
	}

	for _, tt := range tests {
		t.Run(string(tt.role), func(t *testing.T) {
			got := tt.role.CanControlBrowser()
			if got != tt.expected {
				t.Errorf("CanControlBrowser() for %q: expected %v, got %v", tt.role, tt.expected, got)
			}
		})
	}
}

// Chatroom tests

func TestChatroom_Fields(t *testing.T) {
	now := time.Now()
	description := "Test chatroom"
	iconURL := "https://example.com/icon.jpg"

	chatroom := Chatroom{
		ID:          uuid.New(),
		Name:        "Test Room",
		Description: &description,
		IconURL:     &iconURL,
		InviteCode:  "ABC123",
		MasterID:    uuid.New(),
		CreatedAt:   now,
		UpdatedAt:   now,
	}

	if chatroom.Name != "Test Room" {
		t.Errorf("expected Name 'Test Room', got %s", chatroom.Name)
	}

	if chatroom.Description == nil || *chatroom.Description != description {
		t.Error("unexpected Description value")
	}

	if chatroom.InviteCode != "ABC123" {
		t.Errorf("expected InviteCode 'ABC123', got %s", chatroom.InviteCode)
	}
}

func TestChatroomMember_Fields(t *testing.T) {
	now := time.Now()

	member := ChatroomMember{
		ID:         uuid.New(),
		ChatroomID: uuid.New(),
		UserID:     uuid.New(),
		Role:       RoleAdmin,
		IsBanned:   false,
		JoinedAt:   now,
	}

	if member.Role != RoleAdmin {
		t.Errorf("expected Role 'admin', got %s", member.Role)
	}

	if member.IsBanned {
		t.Error("expected IsBanned to be false")
	}
}

func TestCreateChatroomInput_Fields(t *testing.T) {
	description := "A new chatroom"

	input := CreateChatroomInput{
		Name:        "New Room",
		Description: &description,
	}

	if input.Name != "New Room" {
		t.Errorf("expected Name 'New Room', got %s", input.Name)
	}

	if input.Description == nil || *input.Description != description {
		t.Error("unexpected Description value")
	}
}

func TestUpdateChatroomInput_Fields(t *testing.T) {
	name := "Updated Name"
	description := "Updated description"

	input := UpdateChatroomInput{
		Name:        &name,
		Description: &description,
	}

	if input.Name == nil || *input.Name != name {
		t.Error("unexpected Name value")
	}

	if input.Description == nil || *input.Description != description {
		t.Error("unexpected Description value")
	}
}

func TestUpdateMemberRoleInput_Fields(t *testing.T) {
	input := UpdateMemberRoleInput{
		Role: RoleAdmin,
	}

	if input.Role != RoleAdmin {
		t.Errorf("expected Role 'admin', got %s", input.Role)
	}
}

// Message tests

func TestMessage_Fields(t *testing.T) {
	now := time.Now()

	message := Message{
		ID:         uuid.New(),
		ChatroomID: uuid.New(),
		UserID:     uuid.New(),
		Content:    "Hello, World!",
		IsEdited:   false,
		IsDeleted:  false,
		CreatedAt:  now,
		UpdatedAt:  now,
	}

	if message.Content != "Hello, World!" {
		t.Errorf("expected Content 'Hello, World!', got %s", message.Content)
	}

	if message.IsEdited {
		t.Error("expected IsEdited to be false")
	}

	if message.IsDeleted {
		t.Error("expected IsDeleted to be false")
	}
}

func TestMessageReadReceipt_Fields(t *testing.T) {
	now := time.Now()

	receipt := MessageReadReceipt{
		ID:        uuid.New(),
		MessageID: uuid.New(),
		UserID:    uuid.New(),
		ReadAt:    now,
	}

	if receipt.ReadAt != now {
		t.Error("unexpected ReadAt value")
	}
}

func TestSendMessageInput_Fields(t *testing.T) {
	input := SendMessageInput{
		Content: "Test message",
	}

	if input.Content != "Test message" {
		t.Errorf("expected Content 'Test message', got %s", input.Content)
	}
}

func TestEditMessageInput_Fields(t *testing.T) {
	input := EditMessageInput{
		Content: "Edited message",
	}

	if input.Content != "Edited message" {
		t.Errorf("expected Content 'Edited message', got %s", input.Content)
	}
}

func TestMessagePage_Fields(t *testing.T) {
	messages := []*Message{
		{ID: uuid.New(), Content: "Message 1"},
		{ID: uuid.New(), Content: "Message 2"},
	}

	page := MessagePage{
		Messages:   messages,
		NextCursor: "cursor-123",
		HasMore:    true,
	}

	if len(page.Messages) != 2 {
		t.Errorf("expected 2 messages, got %d", len(page.Messages))
	}

	if page.NextCursor != "cursor-123" {
		t.Errorf("expected NextCursor 'cursor-123', got %s", page.NextCursor)
	}

	if !page.HasMore {
		t.Error("expected HasMore to be true")
	}
}

// Friendship tests

func TestFriendRequestStatus_Values(t *testing.T) {
	if FriendRequestPending != "pending" {
		t.Errorf("expected FriendRequestPending 'pending', got %s", FriendRequestPending)
	}

	if FriendRequestAccepted != "accepted" {
		t.Errorf("expected FriendRequestAccepted 'accepted', got %s", FriendRequestAccepted)
	}

	if FriendRequestRejected != "rejected" {
		t.Errorf("expected FriendRequestRejected 'rejected', got %s", FriendRequestRejected)
	}
}

func TestFriendRequest_Fields(t *testing.T) {
	now := time.Now()

	request := FriendRequest{
		ID:         uuid.New(),
		FromUserID: uuid.New(),
		ToUserID:   uuid.New(),
		Status:     FriendRequestPending,
		CreatedAt:  now,
		UpdatedAt:  now,
	}

	if request.Status != FriendRequestPending {
		t.Errorf("expected Status 'pending', got %s", request.Status)
	}
}

func TestFriendship_Fields(t *testing.T) {
	now := time.Now()

	friendship := Friendship{
		ID:        uuid.New(),
		UserID:    uuid.New(),
		FriendID:  uuid.New(),
		CreatedAt: now,
	}

	if friendship.UserID == friendship.FriendID {
		t.Error("UserID and FriendID should be different")
	}
}

func TestSendFriendRequestInput_Fields(t *testing.T) {
	toUserID := uuid.New()

	input := SendFriendRequestInput{
		ToUserID: toUserID,
	}

	if input.ToUserID != toUserID {
		t.Error("unexpected ToUserID value")
	}
}

// Call tests

func TestCall_Fields(t *testing.T) {
	now := time.Now()

	call := Call{
		ID:          uuid.New(),
		ChatroomID:  uuid.New(),
		LiveKitRoom: "room-123",
		StartedBy:   uuid.New(),
		StartedAt:   now,
		IsActive:    true,
	}

	if call.LiveKitRoom != "room-123" {
		t.Errorf("expected LiveKitRoom 'room-123', got %s", call.LiveKitRoom)
	}

	if !call.IsActive {
		t.Error("expected IsActive to be true")
	}

	if call.EndedAt != nil {
		t.Error("expected EndedAt to be nil for active call")
	}
}

func TestCallParticipant_Fields(t *testing.T) {
	now := time.Now()

	participant := CallParticipant{
		ID:       uuid.New(),
		CallID:   uuid.New(),
		UserID:   uuid.New(),
		JoinedAt: now,
		IsMuted:  false,
	}

	if participant.IsMuted {
		t.Error("expected IsMuted to be false")
	}

	if participant.LeftAt != nil {
		t.Error("expected LeftAt to be nil for active participant")
	}
}

func TestBrowserContainer_Fields(t *testing.T) {
	now := time.Now()

	container := BrowserContainer{
		ID:           uuid.New(),
		CallID:       uuid.New(),
		ContainerID:  "container-123",
		LiveKitTrack: "track-456",
		StartedBy:    uuid.New(),
		StartedAt:    now,
		IsActive:     true,
	}

	if container.ContainerID != "container-123" {
		t.Errorf("expected ContainerID 'container-123', got %s", container.ContainerID)
	}

	if container.LiveKitTrack != "track-456" {
		t.Errorf("expected LiveKitTrack 'track-456', got %s", container.LiveKitTrack)
	}

	if !container.IsActive {
		t.Error("expected IsActive to be true")
	}
}

func TestStartCallResponse_Fields(t *testing.T) {
	call := &Call{ID: uuid.New()}
	token := "jwt-token"

	response := StartCallResponse{
		Call:  call,
		Token: token,
	}

	if response.Call != call {
		t.Error("unexpected Call value")
	}

	if response.Token != token {
		t.Errorf("expected Token 'jwt-token', got %s", response.Token)
	}
}

func TestJoinCallResponse_Fields(t *testing.T) {
	call := &Call{ID: uuid.New()}
	token := "jwt-token"

	response := JoinCallResponse{
		Call:  call,
		Token: token,
	}

	if response.Call != call {
		t.Error("unexpected Call value")
	}

	if response.Token != token {
		t.Errorf("expected Token 'jwt-token', got %s", response.Token)
	}
}

func TestBrowserStatusResponse_Fields(t *testing.T) {
	container := &BrowserContainer{ID: uuid.New()}

	// Active browser
	response := BrowserStatusResponse{
		IsActive:  true,
		Container: container,
	}

	if !response.IsActive {
		t.Error("expected IsActive to be true")
	}

	if response.Container != container {
		t.Error("unexpected Container value")
	}

	// Inactive browser
	response = BrowserStatusResponse{
		IsActive:  false,
		Container: nil,
	}

	if response.IsActive {
		t.Error("expected IsActive to be false")
	}

	if response.Container != nil {
		t.Error("expected Container to be nil")
	}
}

func TestTransferMasterInput_Fields(t *testing.T) {
	newMasterID := uuid.New()

	input := TransferMasterInput{
		NewMasterID: newMasterID,
	}

	if input.NewMasterID != newMasterID {
		t.Error("unexpected NewMasterID value")
	}
}

func TestReconciliationResult_Fields(t *testing.T) {
	newMasterID := uuid.New()

	// Test transfer action
	result := ReconciliationResult{
		Action:      "transferred",
		NewMasterID: &newMasterID,
	}

	if result.Action != "transferred" {
		t.Errorf("expected Action 'transferred', got %s", result.Action)
	}

	if result.NewMasterID == nil || *result.NewMasterID != newMasterID {
		t.Error("unexpected NewMasterID value")
	}

	// Test delete action
	result = ReconciliationResult{
		Action:      "deleted",
		NewMasterID: nil,
	}

	if result.Action != "deleted" {
		t.Errorf("expected Action 'deleted', got %s", result.Action)
	}

	if result.NewMasterID != nil {
		t.Error("expected NewMasterID to be nil for delete action")
	}
}
