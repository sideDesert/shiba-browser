package repository_test

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"

	"shiba/internal/models"
	"shiba/internal/repository"
	"shiba/internal/testutil"
)

func TestChatroomRepository_AddFriends(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)
	ctx := context.Background()
	owner := testutil.CreateTestUser(t, pool, "Owner")
	friend := testutil.CreateTestUser(t, pool, "Friend")
	banned := testutil.CreateTestUser(t, pool, "Banned")
	stranger := testutil.CreateTestUser(t, pool, "Stranger")
	room := testutil.CreateTestChatroom(t, pool, owner.ID, "Film Club")
	rooms := repository.NewChatroomRepository(pool)
	friendships := repository.NewFriendshipRepository(pool)
	for _, id := range []uuid.UUID{friend.ID, banned.ID} {
		request, err := friendships.CreateFriendRequest(ctx, owner.ID, id)
		if err != nil {
			t.Fatal(err)
		}
		if err := friendships.AcceptFriendRequest(ctx, request.ID, id); err != nil {
			t.Fatal(err)
		}
	}
	if err := rooms.AddMember(ctx, room.ID, banned.ID, models.RoleMember); err != nil {
		t.Fatal(err)
	}
	if err := rooms.BanMember(ctx, room.ID, banned.ID, nil); err != nil {
		t.Fatal(err)
	}
	selection := []uuid.UUID{friend.ID, banned.ID, stranger.ID, friend.ID}
	if added, err := rooms.AddFriends(ctx, room.ID, owner.ID, selection); err != nil || added != 1 {
		t.Fatalf("expected one eligible friend, got %d, %v", added, err)
	}
	if added, err := rooms.AddFriends(ctx, room.ID, owner.ID, selection); err != nil || added != 0 {
		t.Fatalf("retry changed membership: %d, %v", added, err)
	}
	if _, err := rooms.AddFriends(ctx, room.ID, friend.ID, []uuid.UUID{owner.ID}); !errors.Is(err, repository.ErrInsufficientRole) {
		t.Fatalf("ordinary member attempted to add a friend: %v", err)
	}
}

func TestChatroomRepository_Create(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	repo := repository.NewChatroomRepository(pool)
	user := testutil.CreateTestUser(t, pool, "Alice")

	t.Run("creates chatroom with creator as master", func(t *testing.T) {
		chatroom := &models.Chatroom{
			Name: "Test Room",
		}

		err := repo.Create(context.Background(), chatroom, user.ID)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if chatroom.ID.String() == "" {
			t.Error("expected chatroom ID to be set")
		}
		if chatroom.InviteCode == "" {
			t.Error("expected invite code to be generated")
		}
		if chatroom.MasterID != user.ID {
			t.Errorf("expected master_id %s, got %s", user.ID, chatroom.MasterID)
		}

		member, err := repo.GetMember(context.Background(), chatroom.ID, user.ID)
		if err != nil {
			t.Fatalf("expected creator to be member, got %v", err)
		}
		if member.Role != models.RoleMaster {
			t.Errorf("expected role master, got %s", member.Role)
		}
	})
}

func TestChatroomRepository_GetByID(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	repo := repository.NewChatroomRepository(pool)
	user := testutil.CreateTestUser(t, pool, "Alice")

	chatroom := &models.Chatroom{Name: "Test Room"}
	repo.Create(context.Background(), chatroom, user.ID)

	t.Run("returns chatroom with member count", func(t *testing.T) {
		result, err := repo.GetByID(context.Background(), chatroom.ID)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if result.Name != "Test Room" {
			t.Errorf("expected name 'Test Room', got %s", result.Name)
		}
		if result.MemberCount != 1 {
			t.Errorf("expected member count 1, got %d", result.MemberCount)
		}
	})

	t.Run("returns error for non-existent chatroom", func(t *testing.T) {
		_, err := repo.GetByID(context.Background(), testutil.CreateTestUser(t, pool, "Bob").ID)
		if err != repository.ErrChatroomNotFound {
			t.Errorf("expected ErrChatroomNotFound, got %v", err)
		}
	})
}

func TestChatroomRepository_GetByInviteCode(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	repo := repository.NewChatroomRepository(pool)
	user := testutil.CreateTestUser(t, pool, "Alice")

	chatroom := &models.Chatroom{Name: "Test Room"}
	repo.Create(context.Background(), chatroom, user.ID)

	t.Run("returns chatroom by invite code", func(t *testing.T) {
		result, err := repo.GetByInviteCode(context.Background(), chatroom.InviteCode)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if result.ID != chatroom.ID {
			t.Errorf("expected ID %s, got %s", chatroom.ID, result.ID)
		}
	})

	t.Run("returns error for invalid invite code", func(t *testing.T) {
		_, err := repo.GetByInviteCode(context.Background(), "invalid-code")
		if err != repository.ErrInvalidInviteCode {
			t.Errorf("expected ErrInvalidInviteCode, got %v", err)
		}
	})
}

func TestChatroomRepository_Update(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	repo := repository.NewChatroomRepository(pool)
	user := testutil.CreateTestUser(t, pool, "Alice")

	chatroom := &models.Chatroom{Name: "Test Room"}
	repo.Create(context.Background(), chatroom, user.ID)

	t.Run("updates chatroom fields", func(t *testing.T) {
		newName := "Updated Room"
		newDesc := "A description"
		result, err := repo.Update(context.Background(), chatroom.ID, &models.UpdateChatroomInput{
			Name:        &newName,
			Description: &newDesc,
		})
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if result.Name != newName {
			t.Errorf("expected name %s, got %s", newName, result.Name)
		}
		if *result.Description != newDesc {
			t.Errorf("expected description %s, got %s", newDesc, *result.Description)
		}
	})
}

func TestChatroomRepository_Delete(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	repo := repository.NewChatroomRepository(pool)
	user := testutil.CreateTestUser(t, pool, "Alice")

	chatroom := &models.Chatroom{Name: "Test Room"}
	repo.Create(context.Background(), chatroom, user.ID)

	t.Run("deletes chatroom", func(t *testing.T) {
		err := repo.Delete(context.Background(), chatroom.ID, user.ID)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		_, err = repo.GetByID(context.Background(), chatroom.ID)
		if err != repository.ErrChatroomNotFound {
			t.Errorf("expected ErrChatroomNotFound after delete, got %v", err)
		}
	})
}

func TestChatroomRepository_AddMember(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	repo := repository.NewChatroomRepository(pool)
	creator := testutil.CreateTestUser(t, pool, "Alice")
	newUser := testutil.CreateTestUser(t, pool, "Bob")

	chatroom := &models.Chatroom{Name: "Test Room"}
	repo.Create(context.Background(), chatroom, creator.ID)

	t.Run("adds member successfully", func(t *testing.T) {
		err := repo.AddMember(context.Background(), chatroom.ID, newUser.ID, models.RoleMember)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		member, err := repo.GetMember(context.Background(), chatroom.ID, newUser.ID)
		if err != nil {
			t.Fatalf("expected member to exist, got %v", err)
		}
		if member.Role != models.RoleMember {
			t.Errorf("expected role member, got %s", member.Role)
		}
	})

	t.Run("returns error for duplicate member", func(t *testing.T) {
		err := repo.AddMember(context.Background(), chatroom.ID, newUser.ID, models.RoleMember)
		if err != repository.ErrAlreadyMember {
			t.Errorf("expected ErrAlreadyMember, got %v", err)
		}
	})
}

func TestChatroomRepository_GetMembers(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	repo := repository.NewChatroomRepository(pool)
	creator := testutil.CreateTestUser(t, pool, "Alice")
	member1 := testutil.CreateTestUser(t, pool, "Bob")
	member2 := testutil.CreateTestUser(t, pool, "Charlie")

	chatroom := &models.Chatroom{Name: "Test Room"}
	repo.Create(context.Background(), chatroom, creator.ID)
	repo.AddMember(context.Background(), chatroom.ID, member1.ID, models.RoleAdmin)
	repo.AddMember(context.Background(), chatroom.ID, member2.ID, models.RoleMember)

	t.Run("returns all members with user info sorted by role", func(t *testing.T) {
		members, err := repo.GetMembers(context.Background(), chatroom.ID)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if len(members) != 3 {
			t.Errorf("expected 3 members, got %d", len(members))
		}

		if members[0].Role != models.RoleMaster {
			t.Errorf("expected first member to be master, got %s", members[0].Role)
		}
		if members[1].Role != models.RoleAdmin {
			t.Errorf("expected second member to be admin, got %s", members[1].Role)
		}

		for _, m := range members {
			if m.User == nil {
				t.Error("expected user to be populated")
			}
		}
	})
}

func TestChatroomRepository_UpdateMemberRole(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	repo := repository.NewChatroomRepository(pool)
	creator := testutil.CreateTestUser(t, pool, "Alice")
	member := testutil.CreateTestUser(t, pool, "Bob")

	chatroom := &models.Chatroom{Name: "Test Room"}
	repo.Create(context.Background(), chatroom, creator.ID)
	repo.AddMember(context.Background(), chatroom.ID, member.ID, models.RoleMember)

	t.Run("updates member role", func(t *testing.T) {
		err := repo.UpdateMemberRole(context.Background(), chatroom.ID, member.ID, models.RoleAdmin)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		m, _ := repo.GetMember(context.Background(), chatroom.ID, member.ID)
		if m.Role != models.RoleAdmin {
			t.Errorf("expected role admin, got %s", m.Role)
		}
	})

	t.Run("cannot change master role", func(t *testing.T) {
		err := repo.UpdateMemberRole(context.Background(), chatroom.ID, creator.ID, models.RoleMember)
		if err != repository.ErrCannotRemoveMaster {
			t.Errorf("expected ErrCannotRemoveMaster, got %v", err)
		}
	})
}

func TestChatroomRepository_RemoveMember(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	repo := repository.NewChatroomRepository(pool)
	creator := testutil.CreateTestUser(t, pool, "Alice")
	member := testutil.CreateTestUser(t, pool, "Bob")

	chatroom := &models.Chatroom{Name: "Test Room"}
	repo.Create(context.Background(), chatroom, creator.ID)
	repo.AddMember(context.Background(), chatroom.ID, member.ID, models.RoleMember)

	t.Run("removes member", func(t *testing.T) {
		err := repo.RemoveMember(context.Background(), chatroom.ID, member.ID, nil)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		_, err = repo.GetMember(context.Background(), chatroom.ID, member.ID)
		if err != repository.ErrMemberNotFound {
			t.Errorf("expected ErrMemberNotFound, got %v", err)
		}
	})

	t.Run("cannot remove master", func(t *testing.T) {
		err := repo.RemoveMember(context.Background(), chatroom.ID, creator.ID, nil)
		if err != repository.ErrCannotRemoveMaster {
			t.Errorf("expected ErrCannotRemoveMaster, got %v", err)
		}
	})
}

func TestChatroomRepository_BanMember(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	repo := repository.NewChatroomRepository(pool)
	creator := testutil.CreateTestUser(t, pool, "Alice")
	member := testutil.CreateTestUser(t, pool, "Bob")

	chatroom := &models.Chatroom{Name: "Test Room"}
	repo.Create(context.Background(), chatroom, creator.ID)
	repo.AddMember(context.Background(), chatroom.ID, member.ID, models.RoleMember)

	t.Run("bans member", func(t *testing.T) {
		err := repo.BanMember(context.Background(), chatroom.ID, member.ID, nil)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		m, _ := repo.GetMember(context.Background(), chatroom.ID, member.ID)
		if !m.IsBanned {
			t.Error("expected member to be banned")
		}
	})

	t.Run("banned user cannot rejoin", func(t *testing.T) {
		err := repo.AddMember(context.Background(), chatroom.ID, member.ID, models.RoleMember)
		if err != repository.ErrUserBanned {
			t.Errorf("expected ErrUserBanned, got %v", err)
		}
	})

	t.Run("cannot ban master", func(t *testing.T) {
		err := repo.BanMember(context.Background(), chatroom.ID, creator.ID, nil)
		if err != repository.ErrCannotRemoveMaster {
			t.Errorf("expected ErrCannotRemoveMaster, got %v", err)
		}
	})
}

func TestChatroomRepository_LeaveChatroom(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	repo := repository.NewChatroomRepository(pool)
	creator := testutil.CreateTestUser(t, pool, "Alice")
	member := testutil.CreateTestUser(t, pool, "Bob")

	chatroom := &models.Chatroom{Name: "Test Room"}
	repo.Create(context.Background(), chatroom, creator.ID)
	repo.AddMember(context.Background(), chatroom.ID, member.ID, models.RoleMember)

	t.Run("member can leave", func(t *testing.T) {
		err := repo.LeaveChatroom(context.Background(), chatroom.ID, member.ID)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		isMember, _ := repo.IsMember(context.Background(), chatroom.ID, member.ID)
		if isMember {
			t.Error("expected member to have left")
		}
	})

	t.Run("master cannot leave", func(t *testing.T) {
		err := repo.LeaveChatroom(context.Background(), chatroom.ID, creator.ID)
		if err != repository.ErrCannotLeaveMaster {
			t.Errorf("expected ErrCannotLeaveMaster, got %v", err)
		}
	})
}

func TestChatroomRepository_GetUserChatrooms(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	repo := repository.NewChatroomRepository(pool)
	user := testutil.CreateTestUser(t, pool, "Alice")
	other := testutil.CreateTestUser(t, pool, "Bob")

	room1 := &models.Chatroom{Name: "Room 1"}
	room2 := &models.Chatroom{Name: "Room 2"}
	room3 := &models.Chatroom{Name: "Room 3"}

	repo.Create(context.Background(), room1, user.ID)
	repo.Create(context.Background(), room2, user.ID)
	repo.Create(context.Background(), room3, other.ID)
	repo.AddMember(context.Background(), room3.ID, user.ID, models.RoleMember)

	t.Run("returns all chatrooms user is member of", func(t *testing.T) {
		chatrooms, err := repo.GetUserChatrooms(context.Background(), user.ID)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if len(chatrooms) != 3 {
			t.Errorf("expected 3 chatrooms, got %d", len(chatrooms))
		}

		for _, c := range chatrooms {
			if c.MyRole == "" {
				t.Error("expected my_role to be populated")
			}
		}
	})

	t.Run("loads media room names only for active calls", func(t *testing.T) {
		ctx := context.Background()
		calls := repository.NewCallRepository(pool)
		empty := &models.Call{ChatroomID: room1.ID, LiveKitRoom: "empty-screen", StartedBy: user.ID}
		populated := &models.Call{ChatroomID: room3.ID, LiveKitRoom: "populated-screen", StartedBy: other.ID}
		for _, call := range []*models.Call{empty, populated} {
			if err := calls.Create(ctx, call); err != nil {
				t.Fatal(err)
			}
		}
		if _, err := calls.AddParticipant(ctx, populated.ID, other.ID); err != nil {
			t.Fatal(err)
		}
		rooms, err := repo.GetUserChatrooms(ctx, user.ID)
		if err != nil {
			t.Fatal(err)
		}
		if len(rooms) != 3 || rooms[0].LiveKitRoom == nil || *rooms[0].LiveKitRoom != empty.LiveKitRoom ||
			rooms[1].LiveKitRoom != nil || rooms[2].LiveKitRoom == nil || *rooms[2].LiveKitRoom != populated.LiveKitRoom {
			t.Fatal("unexpected active media rooms")
		}
	})
}

func TestChatroomRepository_RegenerateInviteCode(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	repo := repository.NewChatroomRepository(pool)
	user := testutil.CreateTestUser(t, pool, "Alice")

	chatroom := &models.Chatroom{Name: "Test Room"}
	repo.Create(context.Background(), chatroom, user.ID)
	oldCode := chatroom.InviteCode

	t.Run("generates new invite code", func(t *testing.T) {
		newCode, err := repo.RegenerateInviteCode(context.Background(), chatroom.ID)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if newCode == oldCode {
			t.Error("expected new code to be different")
		}
		if newCode == "" {
			t.Error("expected new code to be non-empty")
		}

		_, err = repo.GetByInviteCode(context.Background(), oldCode)
		if err != repository.ErrInvalidInviteCode {
			t.Errorf("expected old code to be invalid, got %v", err)
		}
	})
}

func TestChatroomRepository_TransferMaster(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	repo := repository.NewChatroomRepository(pool)
	master := testutil.CreateTestUser(t, pool, "Alice")
	admin := testutil.CreateTestUser(t, pool, "Bob")
	member := testutil.CreateTestUser(t, pool, "Charlie")

	chatroom := &models.Chatroom{Name: "Test Room"}
	repo.Create(context.Background(), chatroom, master.ID)
	repo.AddMember(context.Background(), chatroom.ID, admin.ID, models.RoleAdmin)
	repo.AddMember(context.Background(), chatroom.ID, member.ID, models.RoleMember)

	t.Run("transfers master to another member", func(t *testing.T) {
		err := repo.TransferMaster(context.Background(), chatroom.ID, admin.ID, master.ID)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		updatedRoom, _ := repo.GetByID(context.Background(), chatroom.ID)
		if updatedRoom.MasterID != admin.ID {
			t.Errorf("expected new master %s, got %s", admin.ID, updatedRoom.MasterID)
		}

		oldMaster, _ := repo.GetMember(context.Background(), chatroom.ID, master.ID)
		if oldMaster.Role != models.RoleMember {
			t.Errorf("expected old master to be member, got %s", oldMaster.Role)
		}

		newMaster, _ := repo.GetMember(context.Background(), chatroom.ID, admin.ID)
		if newMaster.Role != models.RoleMaster {
			t.Errorf("expected new master to have master role, got %s", newMaster.Role)
		}
	})
}

func TestChatroomRepository_GetNextMasterCandidate(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	repo := repository.NewChatroomRepository(pool)
	master := testutil.CreateTestUser(t, pool, "Alice")
	admin1 := testutil.CreateTestUser(t, pool, "Bob")
	admin2 := testutil.CreateTestUser(t, pool, "Charlie")
	member := testutil.CreateTestUser(t, pool, "Dave")

	chatroom := &models.Chatroom{Name: "Test Room"}
	repo.Create(context.Background(), chatroom, master.ID)
	repo.AddMember(context.Background(), chatroom.ID, member.ID, models.RoleMember)
	repo.AddMember(context.Background(), chatroom.ID, admin1.ID, models.RoleAdmin)
	repo.AddMember(context.Background(), chatroom.ID, admin2.ID, models.RoleAdmin)

	t.Run("returns earliest admin as candidate", func(t *testing.T) {
		candidate, err := repo.GetNextMasterCandidate(context.Background(), chatroom.ID, master.ID)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		// member joined first, then admin1, then admin2
		// So admin1 should be the candidate (earliest admin)
		if candidate.UserID != admin1.ID {
			t.Errorf("expected admin1 as candidate, got %s", candidate.UserID)
		}
	})

	t.Run("returns member when no admins", func(t *testing.T) {
		chatroom2 := &models.Chatroom{Name: "Test Room 2"}
		repo.Create(context.Background(), chatroom2, master.ID)
		repo.AddMember(context.Background(), chatroom2.ID, member.ID, models.RoleMember)

		candidate, err := repo.GetNextMasterCandidate(context.Background(), chatroom2.ID, master.ID)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if candidate.UserID != member.ID {
			t.Errorf("expected member as candidate, got %s", candidate.UserID)
		}
	})

	t.Run("returns nil when master is alone", func(t *testing.T) {
		chatroom3 := &models.Chatroom{Name: "Test Room 3"}
		repo.Create(context.Background(), chatroom3, master.ID)

		candidate, err := repo.GetNextMasterCandidate(context.Background(), chatroom3.ID, master.ID)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if candidate != nil {
			t.Error("expected nil candidate when master is alone")
		}
	})
}

func TestChatroomRepository_LeaveWithReconciliation(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	repo := repository.NewChatroomRepository(pool)

	t.Run("non-master leaves normally", func(t *testing.T) {
		testutil.CleanupDB(t, pool)
		master := testutil.CreateTestUser(t, pool, "Alice")
		member := testutil.CreateTestUser(t, pool, "Bob")

		chatroom := &models.Chatroom{Name: "Test Room"}
		repo.Create(context.Background(), chatroom, master.ID)
		repo.AddMember(context.Background(), chatroom.ID, member.ID, models.RoleMember)

		result, err := repo.LeaveWithReconciliation(context.Background(), chatroom.ID, member.ID)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if result.Action != "left" {
			t.Errorf("expected action 'left', got %s", result.Action)
		}

		isMember, _ := repo.IsMember(context.Background(), chatroom.ID, member.ID)
		if isMember {
			t.Error("expected member to have left")
		}
	})

	t.Run("master transfers when others exist", func(t *testing.T) {
		testutil.CleanupDB(t, pool)
		master := testutil.CreateTestUser(t, pool, "Alice")
		admin := testutil.CreateTestUser(t, pool, "Bob")

		chatroom := &models.Chatroom{Name: "Test Room"}
		repo.Create(context.Background(), chatroom, master.ID)
		repo.AddMember(context.Background(), chatroom.ID, admin.ID, models.RoleAdmin)

		result, err := repo.LeaveWithReconciliation(context.Background(), chatroom.ID, master.ID)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if result.Action != "transferred" {
			t.Errorf("expected action 'transferred', got %s", result.Action)
		}
		if result.NewMasterID == nil || *result.NewMasterID != admin.ID {
			t.Errorf("expected new master to be admin")
		}

		isMember, _ := repo.IsMember(context.Background(), chatroom.ID, master.ID)
		if isMember {
			t.Error("expected old master to have left")
		}

		updatedRoom, err := repo.GetByID(context.Background(), chatroom.ID)
		if err != nil {
			t.Fatalf("expected chatroom to exist, got %v", err)
		}
		if updatedRoom.MasterID != admin.ID {
			t.Errorf("expected new master %s, got %s", admin.ID, updatedRoom.MasterID)
		}
	})

	t.Run("deletes chatroom when master is alone", func(t *testing.T) {
		testutil.CleanupDB(t, pool)
		master := testutil.CreateTestUser(t, pool, "Alice")

		chatroom := &models.Chatroom{Name: "Test Room"}
		repo.Create(context.Background(), chatroom, master.ID)

		result, err := repo.LeaveWithReconciliation(context.Background(), chatroom.ID, master.ID)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if result.Action != "deleted" {
			t.Errorf("expected action 'deleted', got %s", result.Action)
		}

		_, err = repo.GetByID(context.Background(), chatroom.ID)
		if err != repository.ErrChatroomNotFound {
			t.Errorf("expected ErrChatroomNotFound, got %v", err)
		}
	})
}

func TestChatroomRepository_GetMemberCount(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	repo := repository.NewChatroomRepository(pool)
	master := testutil.CreateTestUser(t, pool, "Alice")
	member1 := testutil.CreateTestUser(t, pool, "Bob")
	member2 := testutil.CreateTestUser(t, pool, "Charlie")

	chatroom := &models.Chatroom{Name: "Test Room"}
	repo.Create(context.Background(), chatroom, master.ID)

	t.Run("returns correct count", func(t *testing.T) {
		count, err := repo.GetMemberCount(context.Background(), chatroom.ID)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}
		if count != 1 {
			t.Errorf("expected count 1, got %d", count)
		}

		repo.AddMember(context.Background(), chatroom.ID, member1.ID, models.RoleMember)
		repo.AddMember(context.Background(), chatroom.ID, member2.ID, models.RoleMember)

		count, _ = repo.GetMemberCount(context.Background(), chatroom.ID)
		if count != 3 {
			t.Errorf("expected count 3, got %d", count)
		}
	})
}

func TestChatroomRepository_LeaveWithHost(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)
	ctx := context.Background()
	repo := repository.NewChatroomRepository(pool)
	host := testutil.CreateTestUser(t, pool, "Group host")
	admin := testutil.CreateTestUser(t, pool, "Group admin")
	chosen := testutil.CreateTestUser(t, pool, "Chosen host")
	room := &models.Chatroom{Name: "Host handoff"}
	if err := repo.Create(ctx, room, host.ID); err != nil {
		t.Fatal(err)
	}
	if err := repo.AddMember(ctx, room.ID, admin.ID, models.RoleAdmin); err != nil {
		t.Fatal(err)
	}
	if err := repo.AddMember(ctx, room.ID, chosen.ID, models.RoleMember); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.LeaveWithHost(ctx, room.ID, host.ID, uuid.Nil); err != repository.ErrCannotLeaveMaster {
		t.Fatalf("host leaving without a successor: %v", err)
	}
	if _, err := repo.LeaveWithHost(ctx, room.ID, admin.ID, chosen.ID); err != repository.ErrInsufficientRole {
		t.Fatalf("admin attempting a handoff: %v", err)
	}
	if _, err := repo.LeaveWithHost(ctx, room.ID, host.ID, uuid.New()); err != repository.ErrMemberNotFound {
		t.Fatalf("host choosing an absent member: %v", err)
	}
	stillHost, err := repo.GetMember(ctx, room.ID, host.ID)
	if err != nil || stillHost.Role != models.RoleMaster {
		t.Fatalf("failed handoff changed the host: %v", err)
	}
	result, err := repo.LeaveWithHost(ctx, room.ID, host.ID, chosen.ID)
	if err != nil || result.Action != "transferred" || result.NewMasterID == nil || *result.NewMasterID != chosen.ID {
		t.Fatalf("expected handoff to the selected member, got %v (%v)", result, err)
	}
	if _, err := repo.GetMember(ctx, room.ID, host.ID); err != repository.ErrMemberNotFound {
		t.Fatalf("former host still has membership: %v", err)
	}
	updated, err := repo.GetByID(ctx, room.ID)
	if err != nil || updated.MasterID != chosen.ID {
		t.Fatalf("group did not persist the chosen host: %v", err)
	}
}
