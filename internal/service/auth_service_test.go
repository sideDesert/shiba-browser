package service_test

import (
	"context"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"

	"shiba/internal/repository"
	"shiba/internal/service"
	"shiba/internal/testutil"
)

func TestAuthService_GenerateAndValidateToken(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	userRepo := repository.NewUserRepository(pool)
	authService := service.NewAuthService(
		userRepo,
		"test-client-id",
		"test-client-secret",
		"http://localhost:8080/auth/callback",
		"test-jwt-secret-key-32-chars-long!",
		1, // 1 hour expiry
		7, // 7 days refresh
	)

	user := testutil.CreateTestUser(t, pool, "Alice")

	t.Run("validates access token successfully", func(t *testing.T) {
		// Generate token pair manually using JWT
		now := time.Now()
		accessClaims := jwt.MapClaims{
			"sub":  user.ID.String(),
			"type": "access",
			"iat":  now.Unix(),
			"exp":  now.Add(time.Hour).Unix(),
		}
		accessToken := jwt.NewWithClaims(jwt.SigningMethodHS256, accessClaims)
		tokenString, err := accessToken.SignedString([]byte("test-jwt-secret-key-32-chars-long!"))
		if err != nil {
			t.Fatalf("failed to sign token: %v", err)
		}

		userID, err := authService.ValidateToken(tokenString)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if userID != user.ID {
			t.Errorf("expected user ID %s, got %s", user.ID, userID)
		}
	})

	t.Run("rejects expired token", func(t *testing.T) {
		now := time.Now()
		accessClaims := jwt.MapClaims{
			"sub":  user.ID.String(),
			"type": "access",
			"iat":  now.Add(-2 * time.Hour).Unix(),
			"exp":  now.Add(-1 * time.Hour).Unix(), // Expired 1 hour ago
		}
		accessToken := jwt.NewWithClaims(jwt.SigningMethodHS256, accessClaims)
		tokenString, _ := accessToken.SignedString([]byte("test-jwt-secret-key-32-chars-long!"))

		_, err := authService.ValidateToken(tokenString)
		if err != service.ErrInvalidToken {
			t.Errorf("expected ErrInvalidToken for expired token, got %v", err)
		}
	})

	t.Run("rejects refresh token for validation", func(t *testing.T) {
		now := time.Now()
		refreshClaims := jwt.MapClaims{
			"sub":  user.ID.String(),
			"type": "refresh", // Wrong type
			"iat":  now.Unix(),
			"exp":  now.Add(time.Hour).Unix(),
		}
		refreshToken := jwt.NewWithClaims(jwt.SigningMethodHS256, refreshClaims)
		tokenString, _ := refreshToken.SignedString([]byte("test-jwt-secret-key-32-chars-long!"))

		_, err := authService.ValidateToken(tokenString)
		if err != service.ErrInvalidToken {
			t.Errorf("expected ErrInvalidToken for refresh token, got %v", err)
		}
	})

	t.Run("rejects token with wrong secret", func(t *testing.T) {
		now := time.Now()
		accessClaims := jwt.MapClaims{
			"sub":  user.ID.String(),
			"type": "access",
			"iat":  now.Unix(),
			"exp":  now.Add(time.Hour).Unix(),
		}
		accessToken := jwt.NewWithClaims(jwt.SigningMethodHS256, accessClaims)
		tokenString, _ := accessToken.SignedString([]byte("wrong-secret-key-32-chars-long!!"))

		_, err := authService.ValidateToken(tokenString)
		if err != service.ErrInvalidToken {
			t.Errorf("expected ErrInvalidToken for wrong secret, got %v", err)
		}
	})

	t.Run("rejects malformed token", func(t *testing.T) {
		_, err := authService.ValidateToken("not-a-valid-jwt-token")
		if err != service.ErrInvalidToken {
			t.Errorf("expected ErrInvalidToken for malformed token, got %v", err)
		}
	})

	t.Run("rejects token without sub claim", func(t *testing.T) {
		now := time.Now()
		accessClaims := jwt.MapClaims{
			"type": "access",
			"iat":  now.Unix(),
			"exp":  now.Add(time.Hour).Unix(),
			// Missing "sub" claim
		}
		accessToken := jwt.NewWithClaims(jwt.SigningMethodHS256, accessClaims)
		tokenString, _ := accessToken.SignedString([]byte("test-jwt-secret-key-32-chars-long!"))

		_, err := authService.ValidateToken(tokenString)
		if err != service.ErrInvalidToken {
			t.Errorf("expected ErrInvalidToken for missing sub claim, got %v", err)
		}
	})

	t.Run("rejects token with invalid user ID format", func(t *testing.T) {
		now := time.Now()
		accessClaims := jwt.MapClaims{
			"sub":  "not-a-uuid",
			"type": "access",
			"iat":  now.Unix(),
			"exp":  now.Add(time.Hour).Unix(),
		}
		accessToken := jwt.NewWithClaims(jwt.SigningMethodHS256, accessClaims)
		tokenString, _ := accessToken.SignedString([]byte("test-jwt-secret-key-32-chars-long!"))

		_, err := authService.ValidateToken(tokenString)
		if err == nil {
			t.Error("expected error for invalid user ID format")
		}
	})
}

func TestAuthService_RefreshToken(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	testutil.CleanupDB(t, pool)

	userRepo := repository.NewUserRepository(pool)
	authService := service.NewAuthService(
		userRepo,
		"test-client-id",
		"test-client-secret",
		"http://localhost:8080/auth/callback",
		"test-jwt-secret-key-32-chars-long!",
		1,
		7,
	)

	user := testutil.CreateTestUser(t, pool, "Alice")

	t.Run("refreshes token successfully", func(t *testing.T) {
		now := time.Now()
		refreshClaims := jwt.MapClaims{
			"sub":  user.ID.String(),
			"type": "refresh",
			"iat":  now.Unix(),
			"exp":  now.Add(24 * 7 * time.Hour).Unix(),
		}
		refreshToken := jwt.NewWithClaims(jwt.SigningMethodHS256, refreshClaims)
		tokenString, _ := refreshToken.SignedString([]byte("test-jwt-secret-key-32-chars-long!"))

		tokenPair, err := authService.RefreshToken(context.Background(), tokenString)
		if err != nil {
			t.Fatalf("expected no error, got %v", err)
		}

		if tokenPair.AccessToken == "" {
			t.Error("expected access token to be set")
		}
		if tokenPair.RefreshToken == "" {
			t.Error("expected refresh token to be set")
		}
		if tokenPair.ExpiresIn <= 0 {
			t.Error("expected positive expiry")
		}

		// Verify the new access token is valid
		userID, err := authService.ValidateToken(tokenPair.AccessToken)
		if err != nil {
			t.Fatalf("new access token should be valid: %v", err)
		}
		if userID != user.ID {
			t.Errorf("expected user ID %s, got %s", user.ID, userID)
		}
	})

	t.Run("rejects access token for refresh", func(t *testing.T) {
		now := time.Now()
		accessClaims := jwt.MapClaims{
			"sub":  user.ID.String(),
			"type": "access", // Wrong type
			"iat":  now.Unix(),
			"exp":  now.Add(time.Hour).Unix(),
		}
		accessToken := jwt.NewWithClaims(jwt.SigningMethodHS256, accessClaims)
		tokenString, _ := accessToken.SignedString([]byte("test-jwt-secret-key-32-chars-long!"))

		_, err := authService.RefreshToken(context.Background(), tokenString)
		if err != service.ErrInvalidToken {
			t.Errorf("expected ErrInvalidToken for access token, got %v", err)
		}
	})

	t.Run("rejects expired refresh token", func(t *testing.T) {
		now := time.Now()
		refreshClaims := jwt.MapClaims{
			"sub":  user.ID.String(),
			"type": "refresh",
			"iat":  now.Add(-8 * 24 * time.Hour).Unix(),
			"exp":  now.Add(-1 * 24 * time.Hour).Unix(), // Expired
		}
		refreshToken := jwt.NewWithClaims(jwt.SigningMethodHS256, refreshClaims)
		tokenString, _ := refreshToken.SignedString([]byte("test-jwt-secret-key-32-chars-long!"))

		_, err := authService.RefreshToken(context.Background(), tokenString)
		if err != service.ErrInvalidToken {
			t.Errorf("expected ErrInvalidToken for expired token, got %v", err)
		}
	})

	t.Run("rejects refresh token for non-existent user", func(t *testing.T) {
		now := time.Now()
		nonExistentID := uuid.New()
		refreshClaims := jwt.MapClaims{
			"sub":  nonExistentID.String(),
			"type": "refresh",
			"iat":  now.Unix(),
			"exp":  now.Add(24 * 7 * time.Hour).Unix(),
		}
		refreshToken := jwt.NewWithClaims(jwt.SigningMethodHS256, refreshClaims)
		tokenString, _ := refreshToken.SignedString([]byte("test-jwt-secret-key-32-chars-long!"))

		_, err := authService.RefreshToken(context.Background(), tokenString)
		if err != service.ErrInvalidToken {
			t.Errorf("expected ErrInvalidToken for non-existent user, got %v", err)
		}
	})
}

func TestAuthService_GetAuthURL(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()

	userRepo := repository.NewUserRepository(pool)
	authService := service.NewAuthService(
		userRepo,
		"test-client-id",
		"test-client-secret",
		"http://localhost:8080/auth/callback",
		"test-jwt-secret",
		1,
		7,
	)

	t.Run("generates auth URL with state", func(t *testing.T) {
		state := "random-state-string"
		url := authService.GetAuthURL(state)

		if url == "" {
			t.Error("expected non-empty auth URL")
		}

		// Check that URL contains expected components
		expectedParts := []string{
			"accounts.google.com",
			"client_id=test-client-id",
			"state=" + state,
		}

		for _, part := range expectedParts {
			if !containsString(url, part) {
				t.Errorf("expected URL to contain %s, got %s", part, url)
			}
		}
	})
}

func containsString(s, substr string) bool {
	return len(s) >= len(substr) && (s == substr || len(s) > 0 && containsSubstring(s, substr))
}

func containsSubstring(s, substr string) bool {
	for i := 0; i <= len(s)-len(substr); i++ {
		if s[i:i+len(substr)] == substr {
			return true
		}
	}
	return false
}
