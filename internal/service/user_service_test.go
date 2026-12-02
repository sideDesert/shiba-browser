package service_test

import (
	"context"
	"testing"

	"shiba/internal/models"
	"shiba/internal/repository"
	"shiba/internal/service"
	"shiba/internal/testutil"
)

func TestUserService_GetByID(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	userRepo := repository.NewUserRepository(pool)
	userService := service.NewUserService(userRepo)

	user := testutil.CreateTestUser(t, pool, "Alice")

	t.Run("returns user by ID", func(t *testing.T) {
		result, err := userService.GetByID(context.Background(), user.ID)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if result.ID != user.ID {
			t.Errorf("expected ID %s, got %s", user.ID, result.ID)
		}
		if result.DisplayName != user.DisplayName {
			t.Errorf("expected display name %s, got %s", user.DisplayName, result.DisplayName)
		}
	})

	t.Run("returns error for non-existent user", func(t *testing.T) {
		bob := testutil.CreateTestUser(t, pool, "Bob")
		pool.Exec(context.Background(), "DELETE FROM users WHERE id = $1", bob.ID)

		_, err := userService.GetByID(context.Background(), bob.ID)
		if err != repository.ErrUserNotFound {
			t.Errorf("expected ErrUserNotFound, got %v", err)
		}
	})
}

func TestUserService_Update(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	userRepo := repository.NewUserRepository(pool)
	userService := service.NewUserService(userRepo)

	user := testutil.CreateTestUser(t, pool, "Alice")

	t.Run("updates user display name", func(t *testing.T) {
		newName := "Alice Updated"
		result, err := userService.Update(context.Background(), user.ID, &models.UserUpdate{
			DisplayName: &newName,
		})
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if result.DisplayName != newName {
			t.Errorf("expected display name %s, got %s", newName, result.DisplayName)
		}
	})

	t.Run("updates user avatar URL", func(t *testing.T) {
		avatarURL := "https://example.com/avatar.jpg"
		result, err := userService.Update(context.Background(), user.ID, &models.UserUpdate{
			AvatarURL: &avatarURL,
		})
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if result.AvatarURL == nil || *result.AvatarURL != avatarURL {
			t.Errorf("expected avatar URL %s, got %v", avatarURL, result.AvatarURL)
		}
	})

	t.Run("returns error for non-existent user", func(t *testing.T) {
		bob := testutil.CreateTestUser(t, pool, "Bob")
		pool.Exec(context.Background(), "DELETE FROM users WHERE id = $1", bob.ID)

		newName := "Should Fail"
		_, err := userService.Update(context.Background(), bob.ID, &models.UserUpdate{
			DisplayName: &newName,
		})
		if err != repository.ErrUserNotFound {
			t.Errorf("expected ErrUserNotFound, got %v", err)
		}
	})
}

func TestUserService_Search(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	userRepo := repository.NewUserRepository(pool)
	userService := service.NewUserService(userRepo)

	// Create test users
	testutil.CreateTestUser(t, pool, "Alice")
	testutil.CreateTestUser(t, pool, "Alicia")
	testutil.CreateTestUser(t, pool, "Bob")

	t.Run("searches users by query", func(t *testing.T) {
		results, err := userService.Search(context.Background(), "Ali", 10)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if len(results) != 2 {
			t.Errorf("expected 2 results, got %d", len(results))
		}
	})

	t.Run("respects limit parameter", func(t *testing.T) {
		results, err := userService.Search(context.Background(), "test.com", 1)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if len(results) > 1 {
			t.Errorf("expected at most 1 result, got %d", len(results))
		}
	})

	t.Run("uses default limit for zero", func(t *testing.T) {
		results, err := userService.Search(context.Background(), "test.com", 0)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		// Should use default limit of 20
		if len(results) > 20 {
			t.Errorf("expected at most 20 results (default limit), got %d", len(results))
		}
	})

	t.Run("uses default limit for negative", func(t *testing.T) {
		results, err := userService.Search(context.Background(), "test.com", -5)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		// Should use default limit of 20
		if len(results) > 20 {
			t.Errorf("expected at most 20 results (default limit), got %d", len(results))
		}
	})

	t.Run("caps limit at 50", func(t *testing.T) {
		// Create 60 users to test cap
		for i := 0; i < 60; i++ {
			testutil.CreateTestUser(t, pool, "SearchUser"+string(rune('A'+i%26))+string(rune('0'+i/26)))
		}

		results, err := userService.Search(context.Background(), "test.com", 100)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		// Should cap at 20 (the default, since 100 > 50)
		if len(results) > 20 {
			t.Errorf("expected at most 20 results when limit > 50, got %d", len(results))
		}
	})
}
