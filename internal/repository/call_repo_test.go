package repository_test

import (
	"context"
	"testing"

	"github.com/google/uuid"

	"shiba/internal/models"
	"shiba/internal/repository"
	"shiba/internal/testutil"
)

func TestCallRepository_Create(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	callRepo := repository.NewCallRepository(pool)
	user := testutil.CreateTestUser(t, pool, "Alice")
	chatroom := testutil.CreateTestChatroom(t, pool, user.ID, "Test Room")

	t.Run("creates call successfully", func(t *testing.T) {
		call := &models.Call{
			ChatroomID:  chatroom.ID,
			LiveKitRoom: "room-" + uuid.New().String()[:8],
			StartedBy:   user.ID,
		}

		err := callRepo.Create(context.Background(), call)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if call.ID == uuid.Nil {
			t.Error("expected call ID to be set")
		}
		if !call.IsActive {
			t.Error("expected call to be active")
		}
		if call.StartedAt.IsZero() {
			t.Error("expected started_at to be set")
		}
	})

	t.Run("returns error when active call exists", func(t *testing.T) {
		call := &models.Call{
			ChatroomID:  chatroom.ID,
			LiveKitRoom: "room-" + uuid.New().String()[:8],
			StartedBy:   user.ID,
		}

		err := callRepo.Create(context.Background(), call)
		if err != repository.ErrCallAlreadyActive {
			t.Errorf("expected ErrCallAlreadyActive, got %v", err)
		}
	})
}

func TestCallRepository_GetByID(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	callRepo := repository.NewCallRepository(pool)
	user := testutil.CreateTestUser(t, pool, "Alice")
	chatroom := testutil.CreateTestChatroom(t, pool, user.ID, "Test Room")

	call := &models.Call{
		ChatroomID:  chatroom.ID,
		LiveKitRoom: "room-test",
		StartedBy:   user.ID,
	}
	callRepo.Create(context.Background(), call)

	t.Run("returns call by ID", func(t *testing.T) {
		result, err := callRepo.GetByID(context.Background(), call.ID)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if result.ID != call.ID {
			t.Errorf("expected ID %s, got %s", call.ID, result.ID)
		}
		if result.LiveKitRoom != "room-test" {
			t.Errorf("expected room 'room-test', got %s", result.LiveKitRoom)
		}
	})

	t.Run("returns error for non-existent call", func(t *testing.T) {
		_, err := callRepo.GetByID(context.Background(), uuid.New())
		if err != repository.ErrCallNotFound {
			t.Errorf("expected ErrCallNotFound, got %v", err)
		}
	})
}

func TestCallRepository_GetActiveByChatroomID(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	callRepo := repository.NewCallRepository(pool)
	user := testutil.CreateTestUser(t, pool, "Alice")
	chatroom := testutil.CreateTestChatroom(t, pool, user.ID, "Test Room")

	t.Run("returns error when no active call", func(t *testing.T) {
		_, err := callRepo.GetActiveByChatroomID(context.Background(), chatroom.ID)
		if err != repository.ErrCallNotFound {
			t.Errorf("expected ErrCallNotFound, got %v", err)
		}
	})

	call := &models.Call{
		ChatroomID:  chatroom.ID,
		LiveKitRoom: "room-test",
		StartedBy:   user.ID,
	}
	callRepo.Create(context.Background(), call)

	t.Run("returns active call", func(t *testing.T) {
		result, err := callRepo.GetActiveByChatroomID(context.Background(), chatroom.ID)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if result.ID != call.ID {
			t.Errorf("expected ID %s, got %s", call.ID, result.ID)
		}
	})
}

func TestCallRepository_EndCall(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	callRepo := repository.NewCallRepository(pool)
	user := testutil.CreateTestUser(t, pool, "Alice")
	chatroom := testutil.CreateTestChatroom(t, pool, user.ID, "Test Room")

	call := &models.Call{
		ChatroomID:  chatroom.ID,
		LiveKitRoom: "room-test",
		StartedBy:   user.ID,
	}
	callRepo.Create(context.Background(), call)
	callRepo.AddParticipant(context.Background(), call.ID, user.ID)

	t.Run("ends call and marks participants as left", func(t *testing.T) {
		err := callRepo.EndCall(context.Background(), call.ID)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		// Call should no longer be active
		_, err = callRepo.GetActiveByID(context.Background(), call.ID)
		if err != repository.ErrCallNotFound {
			t.Errorf("expected ErrCallNotFound for ended call, got %v", err)
		}

		// Call should still exist in history
		result, err := callRepo.GetByID(context.Background(), call.ID)
		if err != nil {
			t.Fatalf("expected call to exist in history, got %v", err)
		}
		if result.IsActive {
			t.Error("expected call to be inactive")
		}
		if result.EndedAt == nil {
			t.Error("expected ended_at to be set")
		}
	})
}

func TestCallRepository_Participants(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	callRepo := repository.NewCallRepository(pool)
	user1 := testutil.CreateTestUser(t, pool, "Alice")
	user2 := testutil.CreateTestUser(t, pool, "Bob")
	chatroom := testutil.CreateTestChatroom(t, pool, user1.ID, "Test Room")

	call := &models.Call{
		ChatroomID:  chatroom.ID,
		LiveKitRoom: "room-test",
		StartedBy:   user1.ID,
	}
	callRepo.Create(context.Background(), call)

	t.Run("adds participant", func(t *testing.T) {
		participant, err := callRepo.AddParticipant(context.Background(), call.ID, user1.ID)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if participant.UserID != user1.ID {
			t.Errorf("expected user ID %s, got %s", user1.ID, participant.UserID)
		}
		if participant.JoinedAt.IsZero() {
			t.Error("expected joined_at to be set")
		}
	})

	t.Run("returns error for duplicate participant", func(t *testing.T) {
		_, err := callRepo.AddParticipant(context.Background(), call.ID, user1.ID)
		if err != repository.ErrAlreadyInCall {
			t.Errorf("expected ErrAlreadyInCall, got %v", err)
		}
	})

	t.Run("adds second participant", func(t *testing.T) {
		_, err := callRepo.AddParticipant(context.Background(), call.ID, user2.ID)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}
	})

	t.Run("gets active participants", func(t *testing.T) {
		participants, err := callRepo.GetActiveParticipants(context.Background(), call.ID)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if len(participants) != 2 {
			t.Errorf("expected 2 participants, got %d", len(participants))
		}

		// Verify user info is populated
		for _, p := range participants {
			if p.User == nil {
				t.Error("expected user to be populated")
			}
		}
	})

	t.Run("gets participant count", func(t *testing.T) {
		count, err := callRepo.GetActiveParticipantCount(context.Background(), call.ID)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if count != 2 {
			t.Errorf("expected count 2, got %d", count)
		}
	})

	t.Run("removes participant", func(t *testing.T) {
		err := callRepo.RemoveParticipant(context.Background(), call.ID, user2.ID)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		count, _ := callRepo.GetActiveParticipantCount(context.Background(), call.ID)
		if count != 1 {
			t.Errorf("expected count 1 after remove, got %d", count)
		}
	})

	t.Run("returns error when removing non-participant", func(t *testing.T) {
		err := callRepo.RemoveParticipant(context.Background(), call.ID, user2.ID)
		if err != repository.ErrNotInCall {
			t.Errorf("expected ErrNotInCall, got %v", err)
		}
	})
}

func TestCallRepository_MuteParticipant(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	callRepo := repository.NewCallRepository(pool)
	user := testutil.CreateTestUser(t, pool, "Alice")
	chatroom := testutil.CreateTestChatroom(t, pool, user.ID, "Test Room")

	call := &models.Call{
		ChatroomID:  chatroom.ID,
		LiveKitRoom: "room-test",
		StartedBy:   user.ID,
	}
	callRepo.Create(context.Background(), call)
	callRepo.AddParticipant(context.Background(), call.ID, user.ID)

	t.Run("mutes participant", func(t *testing.T) {
		err := callRepo.SetParticipantMuted(context.Background(), call.ID, user.ID, true)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		participant, _ := callRepo.GetParticipant(context.Background(), call.ID, user.ID)
		if !participant.IsMuted {
			t.Error("expected participant to be muted")
		}
	})

	t.Run("unmutes participant", func(t *testing.T) {
		err := callRepo.SetParticipantMuted(context.Background(), call.ID, user.ID, false)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		participant, _ := callRepo.GetParticipant(context.Background(), call.ID, user.ID)
		if participant.IsMuted {
			t.Error("expected participant to be unmuted")
		}
	})

	t.Run("returns error for non-participant", func(t *testing.T) {
		other := testutil.CreateTestUser(t, pool, "Bob")
		err := callRepo.SetParticipantMuted(context.Background(), call.ID, other.ID, true)
		if err != repository.ErrNotInCall {
			t.Errorf("expected ErrNotInCall, got %v", err)
		}
	})
}

func TestCallRepository_BrowserContainer(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	callRepo := repository.NewCallRepository(pool)
	user := testutil.CreateTestUser(t, pool, "Alice")
	chatroom := testutil.CreateTestChatroom(t, pool, user.ID, "Test Room")

	call := &models.Call{
		ChatroomID:  chatroom.ID,
		LiveKitRoom: "room-test",
		StartedBy:   user.ID,
	}
	callRepo.Create(context.Background(), call)

	t.Run("returns error when no active browser", func(t *testing.T) {
		_, err := callRepo.GetActiveBrowserContainer(context.Background(), call.ID)
		if err != repository.ErrBrowserNotActive {
			t.Errorf("expected ErrBrowserNotActive, got %v", err)
		}
	})

	t.Run("creates browser container", func(t *testing.T) {
		bc := &models.BrowserContainer{
			CallID:       call.ID,
			ContainerID:  "container-123",
			LiveKitTrack: "browser-track",
			StartedBy:    user.ID,
		}

		err := callRepo.CreateBrowserContainer(context.Background(), bc)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if bc.ID == uuid.Nil {
			t.Error("expected browser container ID to be set")
		}
		if !bc.IsActive {
			t.Error("expected browser container to be active")
		}
	})

	t.Run("returns error for duplicate browser", func(t *testing.T) {
		bc := &models.BrowserContainer{
			CallID:       call.ID,
			ContainerID:  "container-456",
			LiveKitTrack: "browser-track-2",
			StartedBy:    user.ID,
		}

		err := callRepo.CreateBrowserContainer(context.Background(), bc)
		if err != repository.ErrBrowserAlreadyActive {
			t.Errorf("expected ErrBrowserAlreadyActive, got %v", err)
		}
	})

	t.Run("gets active browser container", func(t *testing.T) {
		bc, err := callRepo.GetActiveBrowserContainer(context.Background(), call.ID)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if bc.ContainerID != "container-123" {
			t.Errorf("expected container ID 'container-123', got %s", bc.ContainerID)
		}
	})

	t.Run("stops browser container", func(t *testing.T) {
		err := callRepo.StopBrowserContainer(context.Background(), call.ID)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		_, err = callRepo.GetActiveBrowserContainer(context.Background(), call.ID)
		if err != repository.ErrBrowserNotActive {
			t.Errorf("expected ErrBrowserNotActive after stop, got %v", err)
		}
	})

	t.Run("returns error when stopping inactive browser", func(t *testing.T) {
		err := callRepo.StopBrowserContainer(context.Background(), call.ID)
		if err != repository.ErrBrowserNotActive {
			t.Errorf("expected ErrBrowserNotActive, got %v", err)
		}
	})
}

func TestCallRepository_EndActiveCallForChatroom(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	callRepo := repository.NewCallRepository(pool)
	user := testutil.CreateTestUser(t, pool, "Alice")
	chatroom := testutil.CreateTestChatroom(t, pool, user.ID, "Test Room")

	t.Run("does nothing when no active call", func(t *testing.T) {
		err := callRepo.EndActiveCallForChatroom(context.Background(), chatroom.ID)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}
	})

	call := &models.Call{
		ChatroomID:  chatroom.ID,
		LiveKitRoom: "room-test",
		StartedBy:   user.ID,
	}
	callRepo.Create(context.Background(), call)

	t.Run("ends active call for chatroom", func(t *testing.T) {
		err := callRepo.EndActiveCallForChatroom(context.Background(), chatroom.ID)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		_, err = callRepo.GetActiveByChatroomID(context.Background(), chatroom.ID)
		if err != repository.ErrCallNotFound {
			t.Errorf("expected ErrCallNotFound, got %v", err)
		}
	})
}

func TestCallRepository_GetCallWithParticipants(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	callRepo := repository.NewCallRepository(pool)
	user1 := testutil.CreateTestUser(t, pool, "Alice")
	user2 := testutil.CreateTestUser(t, pool, "Bob")
	chatroom := testutil.CreateTestChatroom(t, pool, user1.ID, "Test Room")

	call := &models.Call{
		ChatroomID:  chatroom.ID,
		LiveKitRoom: "room-test",
		StartedBy:   user1.ID,
	}
	callRepo.Create(context.Background(), call)
	callRepo.AddParticipant(context.Background(), call.ID, user1.ID)
	callRepo.AddParticipant(context.Background(), call.ID, user2.ID)

	// Add browser container
	bc := &models.BrowserContainer{
		CallID:       call.ID,
		ContainerID:  "container-123",
		LiveKitTrack: "browser-track",
		StartedBy:    user1.ID,
	}
	callRepo.CreateBrowserContainer(context.Background(), bc)

	t.Run("returns call with participants and browser", func(t *testing.T) {
		result, err := callRepo.GetCallWithParticipants(context.Background(), call.ID)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if len(result.Participants) != 2 {
			t.Errorf("expected 2 participants, got %d", len(result.Participants))
		}

		if result.BrowserContainer == nil {
			t.Error("expected browser container to be populated")
		}
	})
}
