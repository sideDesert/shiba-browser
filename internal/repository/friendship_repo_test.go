package repository_test

import (
	"context"
	"testing"

	"shiba/internal/models"
	"shiba/internal/repository"
	"shiba/internal/testutil"
)

func TestFriendshipRepository_CreateFriendRequest(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	repo := repository.NewFriendshipRepository(pool)
	user1 := testutil.CreateTestUser(t, pool, "Alice")
	user2 := testutil.CreateTestUser(t, pool, "Bob")

	t.Run("creates friend request successfully", func(t *testing.T) {
		req, err := repo.CreateFriendRequest(context.Background(), user1.ID, user2.ID)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if req.FromUserID != user1.ID {
			t.Errorf("expected from_user_id %s, got %s", user1.ID, req.FromUserID)
		}
		if req.ToUserID != user2.ID {
			t.Errorf("expected to_user_id %s, got %s", user2.ID, req.ToUserID)
		}
		if req.Status != models.FriendRequestPending {
			t.Errorf("expected status pending, got %s", req.Status)
		}
	})

	t.Run("cannot send request to self", func(t *testing.T) {
		_, err := repo.CreateFriendRequest(context.Background(), user1.ID, user1.ID)
		if err != repository.ErrCannotFriendSelf {
			t.Errorf("expected ErrCannotFriendSelf, got %v", err)
		}
	})

	t.Run("cannot send duplicate request", func(t *testing.T) {
		testutil.CleanupDB(t, pool)
		user1 := testutil.CreateTestUser(t, pool, "Alice")
		user2 := testutil.CreateTestUser(t, pool, "Bob")

		_, err := repo.CreateFriendRequest(context.Background(), user1.ID, user2.ID)
		if err != nil {
			t.Fatalf("first request should succeed: %v", err)
		}

		_, err = repo.CreateFriendRequest(context.Background(), user1.ID, user2.ID)
		if err != repository.ErrRequestAlreadyExists {
			t.Errorf("expected ErrRequestAlreadyExists, got %v", err)
		}
	})
}

func TestFriendshipRepository_AcceptFriendRequest(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	repo := repository.NewFriendshipRepository(pool)
	user1 := testutil.CreateTestUser(t, pool, "Alice")
	user2 := testutil.CreateTestUser(t, pool, "Bob")

	t.Run("accepts friend request and creates bidirectional friendship", func(t *testing.T) {
		req, err := repo.CreateFriendRequest(context.Background(), user1.ID, user2.ID)
		if err != nil {
			t.Fatalf("failed to create request: %v", err)
		}

		err = repo.AcceptFriendRequest(context.Background(), req.ID, user2.ID)
		if err != nil {
			t.Fatalf("failed to accept request: %v", err)
		}

		areFriends1, err := repo.AreFriends(context.Background(), user1.ID, user2.ID)
		if err != nil {
			t.Fatalf("failed to check friendship: %v", err)
		}
		if !areFriends1 {
			t.Error("expected user1 and user2 to be friends")
		}

		areFriends2, err := repo.AreFriends(context.Background(), user2.ID, user1.ID)
		if err != nil {
			t.Fatalf("failed to check friendship: %v", err)
		}
		if !areFriends2 {
			t.Error("expected user2 and user1 to be friends (reverse)")
		}
	})

	t.Run("only recipient can accept", func(t *testing.T) {
		testutil.CleanupDB(t, pool)
		user1 := testutil.CreateTestUser(t, pool, "Alice")
		user2 := testutil.CreateTestUser(t, pool, "Bob")
		user3 := testutil.CreateTestUser(t, pool, "Charlie")

		req, err := repo.CreateFriendRequest(context.Background(), user1.ID, user2.ID)
		if err != nil {
			t.Fatalf("failed to create request: %v", err)
		}

		err = repo.AcceptFriendRequest(context.Background(), req.ID, user3.ID)
		if err != repository.ErrFriendRequestNotFound {
			t.Errorf("expected ErrFriendRequestNotFound, got %v", err)
		}

		err = repo.AcceptFriendRequest(context.Background(), req.ID, user1.ID)
		if err != repository.ErrFriendRequestNotFound {
			t.Errorf("expected ErrFriendRequestNotFound, got %v", err)
		}
	})
}

func TestFriendshipRepository_RejectFriendRequest(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	repo := repository.NewFriendshipRepository(pool)
	user1 := testutil.CreateTestUser(t, pool, "Alice")
	user2 := testutil.CreateTestUser(t, pool, "Bob")

	t.Run("rejects friend request successfully", func(t *testing.T) {
		req, err := repo.CreateFriendRequest(context.Background(), user1.ID, user2.ID)
		if err != nil {
			t.Fatalf("failed to create request: %v", err)
		}

		err = repo.RejectFriendRequest(context.Background(), req.ID, user2.ID)
		if err != nil {
			t.Fatalf("failed to reject request: %v", err)
		}

		areFriends, err := repo.AreFriends(context.Background(), user1.ID, user2.ID)
		if err != nil {
			t.Fatalf("failed to check friendship: %v", err)
		}
		if areFriends {
			t.Error("expected users not to be friends after rejection")
		}
	})
}

func TestFriendshipRepository_GetFriends(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	repo := repository.NewFriendshipRepository(pool)
	user1 := testutil.CreateTestUser(t, pool, "Alice")
	user2 := testutil.CreateTestUser(t, pool, "Bob")
	user3 := testutil.CreateTestUser(t, pool, "Charlie")

	req1, _ := repo.CreateFriendRequest(context.Background(), user1.ID, user2.ID)
	repo.AcceptFriendRequest(context.Background(), req1.ID, user2.ID)

	req2, _ := repo.CreateFriendRequest(context.Background(), user3.ID, user1.ID)
	repo.AcceptFriendRequest(context.Background(), req2.ID, user1.ID)

	t.Run("returns all friends with user info", func(t *testing.T) {
		friends, err := repo.GetFriends(context.Background(), user1.ID)
		if err != nil {
			t.Fatalf("failed to get friends: %v", err)
		}

		if len(friends) != 2 {
			t.Errorf("expected 2 friends, got %d", len(friends))
		}

		for _, f := range friends {
			if f.Friend == nil {
				t.Error("expected friend user to be populated")
			}
			if f.Friend.DisplayName == "" {
				t.Error("expected friend display name to be populated")
			}
		}
	})
}

func TestFriendshipRepository_RemoveFriend(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	repo := repository.NewFriendshipRepository(pool)
	user1 := testutil.CreateTestUser(t, pool, "Alice")
	user2 := testutil.CreateTestUser(t, pool, "Bob")

	req, _ := repo.CreateFriendRequest(context.Background(), user1.ID, user2.ID)
	repo.AcceptFriendRequest(context.Background(), req.ID, user2.ID)

	t.Run("removes friendship bidirectionally", func(t *testing.T) {
		err := repo.RemoveFriend(context.Background(), user1.ID, user2.ID)
		if err != nil {
			t.Fatalf("failed to remove friend: %v", err)
		}

		areFriends1, _ := repo.AreFriends(context.Background(), user1.ID, user2.ID)
		areFriends2, _ := repo.AreFriends(context.Background(), user2.ID, user1.ID)

		if areFriends1 || areFriends2 {
			t.Error("expected friendship to be removed in both directions")
		}
	})

	t.Run("returns error for non-existent friendship", func(t *testing.T) {
		user3 := testutil.CreateTestUser(t, pool, "Charlie")
		err := repo.RemoveFriend(context.Background(), user1.ID, user3.ID)
		if err != repository.ErrFriendshipNotFound {
			t.Errorf("expected ErrFriendshipNotFound, got %v", err)
		}
	})
}

func TestFriendshipRepository_GetPendingRequests(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	repo := repository.NewFriendshipRepository(pool)
	user1 := testutil.CreateTestUser(t, pool, "Alice")
	user2 := testutil.CreateTestUser(t, pool, "Bob")
	user3 := testutil.CreateTestUser(t, pool, "Charlie")

	repo.CreateFriendRequest(context.Background(), user2.ID, user1.ID)
	repo.CreateFriendRequest(context.Background(), user3.ID, user1.ID)

	incoming, sent, err := repo.GetPendingRequestsForUser(context.Background(), user2.ID)
	if err != nil || incoming != nil || len(sent) != 1 || sent[0].FromUser != nil || sent[0].ToUser == nil || sent[0].ToUser.ID != user1.ID {
		t.Fatalf("incorrect outgoing request: %v, %v", sent, err)
	}
	if _, empty, err := repo.GetPendingRequestsForUser(context.Background(), user1.ID); err != nil || empty != nil {
		t.Fatalf("expected nil outgoing requests, got %v, %v", empty, err)
	}

	t.Run("returns pending requests with sender info", func(t *testing.T) {
		requests, _, err := repo.GetPendingRequestsForUser(context.Background(), user1.ID)
		if err != nil {
			t.Fatalf("failed to get pending requests: %v", err)
		}

		if len(requests) != 2 {
			t.Errorf("expected 2 pending requests, got %d", len(requests))
		}

		for _, req := range requests {
			if req.FromUser == nil {
				t.Error("expected from_user to be populated")
			}
			if req.Status != models.FriendRequestPending {
				t.Errorf("expected pending status, got %s", req.Status)
			}
		}
	})
}

func TestFriendshipRepository_PendingRequestsSeparateAndOrderBothDirections(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)
	ctx := context.Background()
	repo := repository.NewFriendshipRepository(pool)
	me := testutil.CreateTestUser(t, pool, "Me")
	a := testutil.CreateTestUser(t, pool, "First")
	b := testutil.CreateTestUser(t, pool, "Second")
	c := testutil.CreateTestUser(t, pool, "Third")
	d := testutil.CreateTestUser(t, pool, "Fourth")
	other := testutil.CreateTestUser(t, pool, "Other")
	_, err := pool.Exec(ctx, `
		INSERT INTO friend_requests (from_user_id, to_user_id, status, created_at) VALUES
			($2, $1, 'pending', '2026-01-01'),
			($1, $3, 'pending', '2026-01-01'),
			($4, $1, 'pending', '2026-01-03'),
			($1, $5, 'pending', '2026-01-02'),
			($1, $6, 'rejected', '2026-01-04'),
			($6, $1, 'accepted', '2026-01-04'),
			($2, $5, 'pending', '2026-01-04')
	`, me.ID, a.ID, b.ID, c.ID, d.ID, other.ID)
	if err != nil {
		t.Fatal(err)
	}

	received, sent, err := repo.GetPendingRequestsForUser(ctx, me.ID)
	if err != nil || len(received) != 2 || len(sent) != 2 {
		t.Fatalf("received %d sent %d error %v", len(received), len(sent), err)
	}
	for i, peer := range []*models.User{c, a} {
		req := received[i]
		if req.ToUserID != me.ID || req.ToUser != nil || req.FromUser == nil || req.FromUser.ID != peer.ID || req.FromUser.DisplayName != peer.DisplayName {
			t.Errorf("incorrect incoming peer at index %d", i)
		}
	}
	for i, peer := range []*models.User{d, b} {
		req := sent[i]
		if req.FromUserID != me.ID || req.FromUser != nil || req.ToUser == nil || req.ToUser.ID != peer.ID || req.ToUser.DisplayName != peer.DisplayName {
			t.Errorf("incorrect outgoing peer at index %d", i)
		}
	}
	in, out, err := repo.GetPendingRequestsForUser(ctx, other.ID)
	if err != nil || in != nil || out != nil {
		t.Fatalf("expected no pending requests, got %v, %v, %v", in, out, err)
	}
}

func TestFriendshipRepository_CannotRequestIfAlreadyFriends(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	repo := repository.NewFriendshipRepository(pool)
	user1 := testutil.CreateTestUser(t, pool, "Alice")
	user2 := testutil.CreateTestUser(t, pool, "Bob")

	req, _ := repo.CreateFriendRequest(context.Background(), user1.ID, user2.ID)
	repo.AcceptFriendRequest(context.Background(), req.ID, user2.ID)

	t.Run("cannot send request if already friends", func(t *testing.T) {
		_, err := repo.CreateFriendRequest(context.Background(), user1.ID, user2.ID)
		if err != repository.ErrAlreadyFriends {
			t.Errorf("expected ErrAlreadyFriends, got %v", err)
		}

		_, err = repo.CreateFriendRequest(context.Background(), user2.ID, user1.ID)
		if err != repository.ErrAlreadyFriends {
			t.Errorf("expected ErrAlreadyFriends, got %v", err)
		}
	})
}

func TestFriendshipRepository_WithdrawRequest(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)
	ctx := context.Background()
	repo := repository.NewFriendshipRepository(pool)
	sender := testutil.CreateTestUser(t, pool, "sender")
	recipient := testutil.CreateTestUser(t, pool, "recipient")
	request, err := repo.CreateFriendRequest(ctx, sender.ID, recipient.ID)
	if err != nil {
		t.Fatal(err)
	}
	if err := repo.WithdrawRequest(ctx, request.ID, recipient.ID); err != repository.ErrFriendRequestNotFound {
		t.Fatalf("recipient withdrawal: %v", err)
	}
	if err := repo.WithdrawRequest(ctx, request.ID, sender.ID); err != nil {
		t.Fatal(err)
	}
	if err := repo.AcceptFriendRequest(ctx, request.ID, recipient.ID); err != repository.ErrFriendRequestNotFound {
		t.Fatalf("accepted withdrawn request: %v", err)
	}
	request, err = repo.CreateFriendRequest(ctx, sender.ID, recipient.ID)
	if err != nil {
		t.Fatal(err)
	}
	if err := repo.AcceptFriendRequest(ctx, request.ID, recipient.ID); err != nil {
		t.Fatal(err)
	}
	if err := repo.WithdrawRequest(ctx, request.ID, sender.ID); err != repository.ErrFriendRequestNotFound {
		t.Fatalf("withdrew accepted request: %v", err)
	}
}
