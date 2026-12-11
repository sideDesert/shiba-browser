package repository_test

import (
	"context"
	"fmt"
	"testing"

	"shiba/internal/models"
	"shiba/internal/repository"
	"shiba/internal/testutil"
)

func TestUserRepository_Create(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	repo := repository.NewUserRepository(pool)

	t.Run("creates user successfully", func(t *testing.T) {
		user := &models.User{
			GoogleID:    "google-123",
			Email:       "alice@test.com",
			DisplayName: "Alice",
		}

		err := repo.Create(context.Background(), user)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if user.ID.String() == "" || user.ID.String() == "00000000-0000-0000-0000-000000000000" {
			t.Error("expected user ID to be set")
		}
		if user.CreatedAt.IsZero() {
			t.Error("expected created_at to be set")
		}
		if user.UpdatedAt.IsZero() {
			t.Error("expected updated_at to be set")
		}
	})

	t.Run("creates user with avatar URL", func(t *testing.T) {
		testutil.CleanupDB(t, pool)
		avatarURL := "https://example.com/avatar.jpg"
		user := &models.User{
			GoogleID:    "google-456",
			Email:       "bob@test.com",
			DisplayName: "Bob",
			AvatarURL:   &avatarURL,
		}

		err := repo.Create(context.Background(), user)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if user.AvatarURL == nil || *user.AvatarURL != avatarURL {
			t.Errorf("expected avatar URL %s, got %v", avatarURL, user.AvatarURL)
		}
	})

	t.Run("fails on duplicate google_id", func(t *testing.T) {
		testutil.CleanupDB(t, pool)
		user1 := &models.User{
			GoogleID:    "google-same",
			Email:       "user1@test.com",
			DisplayName: "User 1",
		}
		repo.Create(context.Background(), user1)

		user2 := &models.User{
			GoogleID:    "google-same",
			Email:       "user2@test.com",
			DisplayName: "User 2",
		}
		err := repo.Create(context.Background(), user2)
		if err == nil {
			t.Error("expected error for duplicate google_id")
		}
	})

	t.Run("fails on duplicate email", func(t *testing.T) {
		testutil.CleanupDB(t, pool)
		user1 := &models.User{
			GoogleID:    "google-111",
			Email:       "same@test.com",
			DisplayName: "User 1",
		}
		repo.Create(context.Background(), user1)

		user2 := &models.User{
			GoogleID:    "google-222",
			Email:       "same@test.com",
			DisplayName: "User 2",
		}
		err := repo.Create(context.Background(), user2)
		if err == nil {
			t.Error("expected error for duplicate email")
		}
	})
}

func TestUserRepository_GetByID(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	repo := repository.NewUserRepository(pool)
	user := testutil.CreateTestUser(t, pool, "Alice")

	t.Run("returns user by ID", func(t *testing.T) {
		result, err := repo.GetByID(context.Background(), user.ID)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if result.ID != user.ID {
			t.Errorf("expected ID %s, got %s", user.ID, result.ID)
		}
		if result.Email != user.Email {
			t.Errorf("expected email %s, got %s", user.Email, result.Email)
		}
		if result.DisplayName != user.DisplayName {
			t.Errorf("expected display name %s, got %s", user.DisplayName, result.DisplayName)
		}
	})

	t.Run("returns error for non-existent user", func(t *testing.T) {
		bob := testutil.CreateTestUser(t, pool, "Bob")
		pool.Exec(context.Background(), "DELETE FROM users WHERE id = $1", bob.ID)

		_, err := repo.GetByID(context.Background(), bob.ID)
		if err != repository.ErrUserNotFound {
			t.Errorf("expected ErrUserNotFound, got %v", err)
		}
	})
}

func TestUserRepository_GetByGoogleID(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	repo := repository.NewUserRepository(pool)
	user := testutil.CreateTestUser(t, pool, "Alice")

	t.Run("returns user by Google ID", func(t *testing.T) {
		result, err := repo.GetByGoogleID(context.Background(), user.GoogleID)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if result.ID != user.ID {
			t.Errorf("expected ID %s, got %s", user.ID, result.ID)
		}
	})

	t.Run("returns error for non-existent Google ID", func(t *testing.T) {
		_, err := repo.GetByGoogleID(context.Background(), "non-existent-google-id")
		if err != repository.ErrUserNotFound {
			t.Errorf("expected ErrUserNotFound, got %v", err)
		}
	})
}

func TestUserRepository_GetByEmail(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	repo := repository.NewUserRepository(pool)
	user := testutil.CreateTestUser(t, pool, "Alice")

	t.Run("returns user by email", func(t *testing.T) {
		result, err := repo.GetByEmail(context.Background(), user.Email)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if result.ID != user.ID {
			t.Errorf("expected ID %s, got %s", user.ID, result.ID)
		}
	})

	t.Run("returns error for non-existent email", func(t *testing.T) {
		_, err := repo.GetByEmail(context.Background(), "nonexistent@test.com")
		if err != repository.ErrUserNotFound {
			t.Errorf("expected ErrUserNotFound, got %v", err)
		}
	})
}

func TestUserRepository_Update(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	repo := repository.NewUserRepository(pool)
	user := testutil.CreateTestUser(t, pool, "Alice")

	t.Run("updates display name", func(t *testing.T) {
		newName := "Alice Updated"
		result, err := repo.Update(context.Background(), user.ID, &models.UserUpdate{
			DisplayName: &newName,
		})
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if result.DisplayName != newName {
			t.Errorf("expected display name %s, got %s", newName, result.DisplayName)
		}
	})

	t.Run("updates avatar URL", func(t *testing.T) {
		avatarURL := "https://example.com/new-avatar.jpg"
		result, err := repo.Update(context.Background(), user.ID, &models.UserUpdate{
			AvatarURL: &avatarURL,
		})
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if result.AvatarURL == nil || *result.AvatarURL != avatarURL {
			t.Errorf("expected avatar URL %s, got %v", avatarURL, result.AvatarURL)
		}
	})

	t.Run("updates both fields", func(t *testing.T) {
		newName := "Alice Both"
		newAvatar := "https://example.com/both.jpg"
		result, err := repo.Update(context.Background(), user.ID, &models.UserUpdate{
			DisplayName: &newName,
			AvatarURL:   &newAvatar,
		})
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if result.DisplayName != newName {
			t.Errorf("expected display name %s, got %s", newName, result.DisplayName)
		}
		if result.AvatarURL == nil || *result.AvatarURL != newAvatar {
			t.Errorf("expected avatar URL %s, got %v", newAvatar, result.AvatarURL)
		}
	})

	t.Run("returns error for non-existent user", func(t *testing.T) {
		bob := testutil.CreateTestUser(t, pool, "Bob")
		pool.Exec(context.Background(), "DELETE FROM users WHERE id = $1", bob.ID)

		newName := "Should Fail"
		_, err := repo.Update(context.Background(), bob.ID, &models.UserUpdate{
			DisplayName: &newName,
		})
		if err != repository.ErrUserNotFound {
			t.Errorf("expected ErrUserNotFound, got %v", err)
		}
	})
}

func TestUserRepository_Search(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	repo := repository.NewUserRepository(pool)

	testutil.CreateTestUser(t, pool, "Alice")
	testutil.CreateTestUser(t, pool, "Alicia")
	testutil.CreateTestUser(t, pool, "Bob")
	testutil.CreateTestUser(t, pool, "Charlie")

	t.Run("searches by display name prefix", func(t *testing.T) {
		results, err := repo.Search(context.Background(), "Ali", 10)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if len(results) != 2 {
			t.Errorf("expected 2 results, got %d", len(results))
		}
	})

	t.Run("searches by email", func(t *testing.T) {
		results, err := repo.Search(context.Background(), "bob@", 10)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if len(results) != 1 {
			t.Errorf("expected 1 result, got %d", len(results))
		}
		if results[0].DisplayName != "Bob" {
			t.Errorf("expected display name Bob, got %s", results[0].DisplayName)
		}
	})

	t.Run("case insensitive search", func(t *testing.T) {
		results, err := repo.Search(context.Background(), "ALICE", 10)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if len(results) != 1 {
			t.Errorf("expected 1 result (Alice), got %d", len(results))
		}
	})

	t.Run("respects limit", func(t *testing.T) {
		results, err := repo.Search(context.Background(), "test.com", 2)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if len(results) > 2 {
			t.Errorf("expected at most 2 results, got %d", len(results))
		}
	})

	t.Run("returns empty for no matches", func(t *testing.T) {
		results, err := repo.Search(context.Background(), "zzz-no-match", 10)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if len(results) != 0 {
			t.Errorf("expected 0 results, got %d", len(results))
		}
	})

	t.Run("results sorted by display name", func(t *testing.T) {
		results, err := repo.Search(context.Background(), "test.com", 10)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		for i := 1; i < len(results); i++ {
			if results[i-1].DisplayName > results[i].DisplayName {
				t.Errorf("results not sorted: %s > %s", results[i-1].DisplayName, results[i].DisplayName)
			}
		}
	})
}

func TestFriendNumberLookup(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)
	ctx := context.Background()
	repo := repository.NewUserRepository(pool)
	for _, login := range []string{"first", "second"} {
		user := &models.User{GoogleID: login, Email: login + "@example.test", DisplayName: "Same Name"}
		if err := repo.Create(ctx, user); err != nil {
			t.Fatal(err)
		}
		handle := fmt.Sprintf("#%d", user.FriendNumber)
		found, err := repo.Search(ctx, handle, 10)
		if err != nil || len(found) != 1 || found[0].ID != user.ID {
			t.Fatalf("wrong account for %s: %v %v", handle, found, err)
		}
	}
	found, err := repo.Search(ctx, "Same Name", 10)
	if err != nil || len(found) != 2 || found[0].FriendNumber == found[1].FriendNumber {
		t.Fatalf("duplicate-name search: %v %v", found, err)
	}
	for _, query := range []string{"#1", "#abc", "#9999999999999999999999999"} {
		results, err := repo.Search(ctx, query, 10)
		if err != nil || len(results) != 0 {
			t.Fatalf("unexpected result for %s: %v %v", query, results, err)
		}
	}
}
