package handler_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"

	"shiba/internal/handler"
	"shiba/internal/middleware"
)

func TestInvalidRouteChecksIdentityFirst(t *testing.T) {
	for resource, handle := range map[string]http.HandlerFunc{
		"chatroom": new(handler.MessageHandler).GetMessages,
		"message":  new(handler.MessageHandler).EditMessage,
		"call":     new(handler.CallHandler).StopBrowser,
	} {
		t.Run(resource, func(t *testing.T) {
			for _, tc := range []struct {
				user   string
				status int
				code   string
			}{
				{"", http.StatusUnauthorized, "unauthorized"},
				{"bad", http.StatusBadRequest, "invalid_id"},
				{uuid.NewString(), http.StatusBadRequest, "invalid_" + resource + "_id"},
			} {
				r := httptest.NewRequest(http.MethodPost, "/", nil)
				if tc.user != "" {
					r = r.WithContext(middleware.WithUserID(r.Context(), tc.user))
				}
				w := httptest.NewRecorder()
				handle(w, r)
				var body handler.ErrorResponse
				if json.Unmarshal(w.Body.Bytes(), &body) != nil || w.Code != tc.status || body.Error != tc.code {
					t.Fatalf("wanted %d %s, got %d %s", tc.status, tc.code, w.Code, w.Body)
				}
			}
		})
	}
}
