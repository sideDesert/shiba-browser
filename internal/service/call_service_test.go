package service_test

import (
	"context"
	"testing"

	"shiba/internal/models"
	"shiba/internal/repository"
	"shiba/internal/testutil"
)

// Note: Full CallService tests require mocking the LiveKit client.
// These tests focus on the repository layer behavior which is what the service calls.
// Integration tests would need a running LiveKit server.

func TestCallService_PermissionChecks(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	chatroomRepo := repository.NewChatroomRepository(pool)
	callRepo := repository.NewCallRepository(pool)

	master := testutil.CreateTestUser(t, pool, "Master")
	admin := testutil.CreateTestUser(t, pool, "Admin")
	member := testutil.CreateTestUser(t, pool, "Member")

	chatroom := testutil.CreateTestChatroom(t, pool, master.ID, "Test Room")
	chatroomRepo.AddMember(context.Background(), chatroom.ID, admin.ID, models.RoleAdmin)
	chatroomRepo.AddMember(context.Background(), chatroom.ID, member.ID, models.RoleMember)

	t.Run("master can start calls (role permissions)", func(t *testing.T) {
		masterMember, err := chatroomRepo.GetMember(context.Background(), chatroom.ID, master.ID)
		if err != nil {
			t.Fatalf("failed to get master member: %v", err)
		}

		if !masterMember.Role.CanStartCall() {
			t.Error("expected master to be able to start calls")
		}
	})

	t.Run("admin can start calls (role permissions)", func(t *testing.T) {
		adminMember, err := chatroomRepo.GetMember(context.Background(), chatroom.ID, admin.ID)
		if err != nil {
			t.Fatalf("failed to get admin member: %v", err)
		}

		if !adminMember.Role.CanStartCall() {
			t.Error("expected admin to be able to start calls")
		}
	})

	t.Run("member cannot start calls (role permissions)", func(t *testing.T) {
		memberRecord, err := chatroomRepo.GetMember(context.Background(), chatroom.ID, member.ID)
		if err != nil {
			t.Fatalf("failed to get member: %v", err)
		}

		if memberRecord.Role.CanStartCall() {
			t.Error("expected member NOT to be able to start calls")
		}
	})

	t.Run("master can manage members", func(t *testing.T) {
		masterMember, _ := chatroomRepo.GetMember(context.Background(), chatroom.ID, master.ID)
		if !masterMember.Role.CanManageMembers() {
			t.Error("expected master to be able to manage members")
		}
	})

	t.Run("admin can manage members", func(t *testing.T) {
		adminMember, _ := chatroomRepo.GetMember(context.Background(), chatroom.ID, admin.ID)
		if !adminMember.Role.CanManageMembers() {
			t.Error("expected admin to be able to manage members")
		}
	})

	t.Run("member cannot manage members", func(t *testing.T) {
		memberRecord, _ := chatroomRepo.GetMember(context.Background(), chatroom.ID, member.ID)
		if memberRecord.Role.CanManageMembers() {
			t.Error("expected member NOT to be able to manage members")
		}
	})

	// Test call participant management at repository level
	t.Run("call participant lifecycle", func(t *testing.T) {
		testutil.CleanupDB(t, pool)
		master := testutil.CreateTestUser(t, pool, "Master")
		user1 := testutil.CreateTestUser(t, pool, "User1")
		chatroom := testutil.CreateTestChatroom(t, pool, master.ID, "Test Room")

		// Create call
		call := &models.Call{
			ChatroomID:  chatroom.ID,
			LiveKitRoom: "test-room",
			StartedBy:   master.ID,
		}
		err := callRepo.Create(context.Background(), call)
		if err != nil {
			t.Fatalf("failed to create call: %v", err)
		}

		// Add participant
		participant, err := callRepo.AddParticipant(context.Background(), call.ID, master.ID)
		if err != nil {
			t.Fatalf("failed to add participant: %v", err)
		}
		if participant.UserID != master.ID {
			t.Errorf("expected user ID %s, got %s", master.ID, participant.UserID)
		}

		// Add second participant
		chatroomRepo.AddMember(context.Background(), chatroom.ID, user1.ID, models.RoleMember)
		_, err = callRepo.AddParticipant(context.Background(), call.ID, user1.ID)
		if err != nil {
			t.Fatalf("failed to add second participant: %v", err)
		}

		// Get count
		count, err := callRepo.GetActiveParticipantCount(context.Background(), call.ID)
		if err != nil {
			t.Fatalf("failed to get count: %v", err)
		}
		if count != 2 {
			t.Errorf("expected 2 participants, got %d", count)
		}

		// Check user in call
		inCall, err := callRepo.IsUserInCall(context.Background(), call.ID, master.ID)
		if err != nil {
			t.Fatalf("failed to check if user in call: %v", err)
		}
		if !inCall {
			t.Error("expected master to be in call")
		}

		// Remove participant
		err = callRepo.RemoveParticipant(context.Background(), call.ID, user1.ID)
		if err != nil {
			t.Fatalf("failed to remove participant: %v", err)
		}

		count, _ = callRepo.GetActiveParticipantCount(context.Background(), call.ID)
		if count != 1 {
			t.Errorf("expected 1 participant after removal, got %d", count)
		}

		// End call
		err = callRepo.EndCall(context.Background(), call.ID)
		if err != nil {
			t.Fatalf("failed to end call: %v", err)
		}

		// Verify call ended
		_, err = callRepo.GetActiveByID(context.Background(), call.ID)
		if err != repository.ErrCallNotFound {
			t.Errorf("expected ErrCallNotFound for ended call, got %v", err)
		}
	})
}

func TestCallService_MuteParticipant(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	callRepo := repository.NewCallRepository(pool)

	master := testutil.CreateTestUser(t, pool, "Master")
	member := testutil.CreateTestUser(t, pool, "Member")
	chatroom := testutil.CreateTestChatroom(t, pool, master.ID, "Test Room")

	// Add member to chatroom
	chatroomRepo := repository.NewChatroomRepository(pool)
	chatroomRepo.AddMember(context.Background(), chatroom.ID, member.ID, models.RoleMember)

	// Create call
	call := &models.Call{
		ChatroomID:  chatroom.ID,
		LiveKitRoom: "test-room",
		StartedBy:   master.ID,
	}
	callRepo.Create(context.Background(), call)
	callRepo.AddParticipant(context.Background(), call.ID, master.ID)
	callRepo.AddParticipant(context.Background(), call.ID, member.ID)

	t.Run("mutes participant", func(t *testing.T) {
		err := callRepo.SetParticipantMuted(context.Background(), call.ID, member.ID, true)
		if err != nil {
			t.Fatalf("failed to mute participant: %v", err)
		}

		participant, err := callRepo.GetParticipant(context.Background(), call.ID, member.ID)
		if err != nil {
			t.Fatalf("failed to get participant: %v", err)
		}

		if !participant.IsMuted {
			t.Error("expected participant to be muted")
		}
	})

	t.Run("unmutes participant", func(t *testing.T) {
		err := callRepo.SetParticipantMuted(context.Background(), call.ID, member.ID, false)
		if err != nil {
			t.Fatalf("failed to unmute participant: %v", err)
		}

		participant, err := callRepo.GetParticipant(context.Background(), call.ID, member.ID)
		if err != nil {
			t.Fatalf("failed to get participant: %v", err)
		}

		if participant.IsMuted {
			t.Error("expected participant to be unmuted")
		}
	})

	t.Run("returns error for non-participant", func(t *testing.T) {
		nonParticipant := testutil.CreateTestUser(t, pool, "NonParticipant")
		err := callRepo.SetParticipantMuted(context.Background(), call.ID, nonParticipant.ID, true)
		if err != repository.ErrNotInCall {
			t.Errorf("expected ErrNotInCall, got %v", err)
		}
	})
}

func TestCallService_AutoEndOnEmpty(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	callRepo := repository.NewCallRepository(pool)

	master := testutil.CreateTestUser(t, pool, "Master")
	chatroom := testutil.CreateTestChatroom(t, pool, master.ID, "Test Room")

	// Create call with one participant
	call := &models.Call{
		ChatroomID:  chatroom.ID,
		LiveKitRoom: "test-room",
		StartedBy:   master.ID,
	}
	callRepo.Create(context.Background(), call)
	callRepo.AddParticipant(context.Background(), call.ID, master.ID)

	t.Run("simulates auto-end check logic", func(t *testing.T) {
		// Remove the last participant
		err := callRepo.RemoveParticipant(context.Background(), call.ID, master.ID)
		if err != nil {
			t.Fatalf("failed to remove participant: %v", err)
		}

		// Check if call is empty
		count, err := callRepo.GetActiveParticipantCount(context.Background(), call.ID)
		if err != nil {
			t.Fatalf("failed to get count: %v", err)
		}

		if count != 0 {
			t.Errorf("expected 0 participants, got %d", count)
		}

		// In real service, this would trigger endCallInternal
		// Simulate by ending the call
		err = callRepo.EndCall(context.Background(), call.ID)
		if err != nil {
			t.Fatalf("failed to end call: %v", err)
		}

		// Verify no active call
		_, err = callRepo.GetActiveByChatroomID(context.Background(), chatroom.ID)
		if err != repository.ErrCallNotFound {
			t.Errorf("expected ErrCallNotFound, got %v", err)
		}
	})
}
