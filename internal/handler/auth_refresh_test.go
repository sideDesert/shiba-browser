package handler_test

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"

	"shiba/internal/handler"
	"shiba/internal/repository"
	"shiba/internal/service"
	"shiba/internal/testutil"
)

func TestRefreshIdentityOutcomes(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	const key = "refresh-handler-test-only"
	h := handler.NewAuthHandler(service.NewAuthService(repository.NewUserRepository(pool), "", "", "", key, 1, 7))
	user := testutil.CreateTestUser(t, pool, uuid.NewString())
	canceled, cancel := context.WithCancel(context.Background())
	cancel()
	for _, tc := range []struct {
		name   string
		ctx    context.Context
		id     uuid.UUID
		status int
	}{
		{"available", context.Background(), user.ID, http.StatusOK},
		{"deleted", context.Background(), uuid.New(), http.StatusUnauthorized},
		{"lookup interrupted", canceled, user.ID, http.StatusServiceUnavailable},
	} {
		t.Run(tc.name, func(t *testing.T) {
			token := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.MapClaims{"sub": tc.id.String(), "type": "refresh", "exp": time.Now().Add(time.Hour).Unix()})
			value, err := token.SignedString([]byte(key))
			if err != nil {
				t.Fatal(err)
			}
			body, err := json.Marshal(handler.RefreshRequest{RefreshToken: value})
			if err != nil {
				t.Fatal(err)
			}
			req := httptest.NewRequestWithContext(tc.ctx, http.MethodPost, "/auth/refresh", bytes.NewReader(body))
			w := httptest.NewRecorder()
			h.RefreshToken(w, req)
			if w.Code != tc.status {
				t.Fatalf("status %d, want %d", w.Code, tc.status)
			}
		})
	}
}
