package middleware_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"

	"shiba/internal/middleware"
)

const testSecret = "test-jwt-secret-key-32-chars-long!"

func generateTestToken(userID string, expiry time.Time) string {
	claims := jwt.MapClaims{
		"sub":  userID,
		"type": "access",
		"iat":  time.Now().Unix(),
		"exp":  expiry.Unix(),
	}
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	tokenString, _ := token.SignedString([]byte(testSecret))
	return tokenString
}

func TestAuthMiddleware_Authenticate(t *testing.T) {
	authMiddleware := middleware.NewAuthMiddleware(testSecret)

	// Create a simple handler that returns 200 OK if authenticated
	nextHandler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		userID, ok := middleware.GetUserID(r.Context())
		if !ok {
			w.WriteHeader(http.StatusInternalServerError)
			return
		}
		w.WriteHeader(http.StatusOK)
		w.Write([]byte(userID))
	})

	handler := authMiddleware.Authenticate(nextHandler)

	t.Run("accepts valid token", func(t *testing.T) {
		userID := uuid.New().String()
		token := generateTestToken(userID, time.Now().Add(time.Hour))

		req := httptest.NewRequest("GET", "/api/test", nil)
		req.Header.Set("Authorization", "Bearer "+token)
		rr := httptest.NewRecorder()

		handler.ServeHTTP(rr, req)

		if rr.Code != http.StatusOK {
			t.Errorf("expected status 200, got %d: %s", rr.Code, rr.Body.String())
		}

		if rr.Body.String() != userID {
			t.Errorf("expected user ID %s, got %s", userID, rr.Body.String())
		}
	})

	t.Run("rejects missing authorization header", func(t *testing.T) {
		req := httptest.NewRequest("GET", "/api/test", nil)
		rr := httptest.NewRecorder()

		handler.ServeHTTP(rr, req)

		if rr.Code != http.StatusUnauthorized {
			t.Errorf("expected status 401, got %d", rr.Code)
		}
	})

	t.Run("rejects empty authorization header", func(t *testing.T) {
		req := httptest.NewRequest("GET", "/api/test", nil)
		req.Header.Set("Authorization", "")
		rr := httptest.NewRecorder()

		handler.ServeHTTP(rr, req)

		if rr.Code != http.StatusUnauthorized {
			t.Errorf("expected status 401, got %d", rr.Code)
		}
	})

	t.Run("rejects invalid authorization format - no Bearer", func(t *testing.T) {
		req := httptest.NewRequest("GET", "/api/test", nil)
		req.Header.Set("Authorization", "Basic abc123")
		rr := httptest.NewRecorder()

		handler.ServeHTTP(rr, req)

		if rr.Code != http.StatusUnauthorized {
			t.Errorf("expected status 401, got %d", rr.Code)
		}
	})

	t.Run("rejects invalid authorization format - single part", func(t *testing.T) {
		req := httptest.NewRequest("GET", "/api/test", nil)
		req.Header.Set("Authorization", "BearerToken")
		rr := httptest.NewRecorder()

		handler.ServeHTTP(rr, req)

		if rr.Code != http.StatusUnauthorized {
			t.Errorf("expected status 401, got %d", rr.Code)
		}
	})

	t.Run("rejects expired token", func(t *testing.T) {
		userID := uuid.New().String()
		token := generateTestToken(userID, time.Now().Add(-time.Hour)) // Expired 1 hour ago

		req := httptest.NewRequest("GET", "/api/test", nil)
		req.Header.Set("Authorization", "Bearer "+token)
		rr := httptest.NewRecorder()

		handler.ServeHTTP(rr, req)

		if rr.Code != http.StatusUnauthorized {
			t.Errorf("expected status 401 for expired token, got %d", rr.Code)
		}
	})

	t.Run("rejects token with wrong secret", func(t *testing.T) {
		claims := jwt.MapClaims{
			"sub":  uuid.New().String(),
			"type": "access",
			"iat":  time.Now().Unix(),
			"exp":  time.Now().Add(time.Hour).Unix(),
		}
		token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
		tokenString, _ := token.SignedString([]byte("wrong-secret-key-32-chars-long!!"))

		req := httptest.NewRequest("GET", "/api/test", nil)
		req.Header.Set("Authorization", "Bearer "+tokenString)
		rr := httptest.NewRecorder()

		handler.ServeHTTP(rr, req)

		if rr.Code != http.StatusUnauthorized {
			t.Errorf("expected status 401 for wrong secret, got %d", rr.Code)
		}
	})

	t.Run("rejects malformed token", func(t *testing.T) {
		req := httptest.NewRequest("GET", "/api/test", nil)
		req.Header.Set("Authorization", "Bearer not.a.valid.jwt.token")
		rr := httptest.NewRecorder()

		handler.ServeHTTP(rr, req)

		if rr.Code != http.StatusUnauthorized {
			t.Errorf("expected status 401 for malformed token, got %d", rr.Code)
		}
	})

	t.Run("rejects token without sub claim", func(t *testing.T) {
		claims := jwt.MapClaims{
			"type": "access",
			"iat":  time.Now().Unix(),
			"exp":  time.Now().Add(time.Hour).Unix(),
			// Missing "sub" claim
		}
		token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
		tokenString, _ := token.SignedString([]byte(testSecret))

		req := httptest.NewRequest("GET", "/api/test", nil)
		req.Header.Set("Authorization", "Bearer "+tokenString)
		rr := httptest.NewRecorder()

		handler.ServeHTTP(rr, req)

		if rr.Code != http.StatusUnauthorized {
			t.Errorf("expected status 401 for missing sub claim, got %d", rr.Code)
		}
	})

	t.Run("rejects token with non-string sub claim", func(t *testing.T) {
		claims := jwt.MapClaims{
			"sub":  12345, // Integer instead of string
			"type": "access",
			"iat":  time.Now().Unix(),
			"exp":  time.Now().Add(time.Hour).Unix(),
		}
		token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
		tokenString, _ := token.SignedString([]byte(testSecret))

		req := httptest.NewRequest("GET", "/api/test", nil)
		req.Header.Set("Authorization", "Bearer "+tokenString)
		rr := httptest.NewRecorder()

		handler.ServeHTTP(rr, req)

		if rr.Code != http.StatusUnauthorized {
			t.Errorf("expected status 401 for non-string sub claim, got %d", rr.Code)
		}
	})

	t.Run("rejects token with different signing algorithm", func(t *testing.T) {
		claims := jwt.MapClaims{
			"sub":  uuid.New().String(),
			"type": "access",
			"iat":  time.Now().Unix(),
			"exp":  time.Now().Add(time.Hour).Unix(),
		}
		// Use a different algorithm (none) - this should be rejected
		token := jwt.NewWithClaims(jwt.SigningMethodNone, claims)
		tokenString, _ := token.SignedString(jwt.UnsafeAllowNoneSignatureType)

		req := httptest.NewRequest("GET", "/api/test", nil)
		req.Header.Set("Authorization", "Bearer "+tokenString)
		rr := httptest.NewRecorder()

		handler.ServeHTTP(rr, req)

		if rr.Code != http.StatusUnauthorized {
			t.Errorf("expected status 401 for none algorithm, got %d", rr.Code)
		}
	})
}

func TestGetUserID(t *testing.T) {
	t.Run("returns user ID from context", func(t *testing.T) {
		userID := uuid.New().String()
		ctx := context.WithValue(context.Background(), middleware.UserIDKey, userID)

		result, ok := middleware.GetUserID(ctx)
		if !ok {
			t.Error("expected ok to be true")
		}
		if result != userID {
			t.Errorf("expected user ID %s, got %s", userID, result)
		}
	})

	t.Run("returns false when user ID not in context", func(t *testing.T) {
		ctx := context.Background()

		_, ok := middleware.GetUserID(ctx)
		if ok {
			t.Error("expected ok to be false when user ID not in context")
		}
	})

	t.Run("returns false when value is not a string", func(t *testing.T) {
		ctx := context.WithValue(context.Background(), middleware.UserIDKey, 12345)

		_, ok := middleware.GetUserID(ctx)
		if ok {
			t.Error("expected ok to be false when value is not a string")
		}
	})
}

func TestWithUserID(t *testing.T) {
	t.Run("adds user ID to context", func(t *testing.T) {
		userID := uuid.New().String()
		ctx := middleware.WithUserID(context.Background(), userID)

		result, ok := middleware.GetUserID(ctx)
		if !ok {
			t.Error("expected ok to be true")
		}
		if result != userID {
			t.Errorf("expected user ID %s, got %s", userID, result)
		}
	})

	t.Run("overwrites existing user ID", func(t *testing.T) {
		oldID := uuid.New().String()
		newID := uuid.New().String()

		ctx := middleware.WithUserID(context.Background(), oldID)
		ctx = middleware.WithUserID(ctx, newID)

		result, ok := middleware.GetUserID(ctx)
		if !ok {
			t.Error("expected ok to be true")
		}
		if result != newID {
			t.Errorf("expected new user ID %s, got %s", newID, result)
		}
	})
}
