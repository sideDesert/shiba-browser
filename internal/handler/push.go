package handler

import (
	"encoding/json"
	"net/http"

	webpush "github.com/SherClockHolmes/webpush-go"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"shiba/internal/push"
)

func Push(pool *pgxpool.Pool, publicKey string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "private, no-store")
		user, ok := authenticatedUser(w, r)
		if !ok {
			return
		}
		ctx := r.Context()
		device, _ := uuid.Parse(r.Header.Get("X-Push-Device"))
		var err error
		switch r.Method {
		case http.MethodGet:
			var endpoint string
			if device != uuid.Nil {
				err = pool.QueryRow(ctx, `SELECT COALESCE((SELECT endpoint FROM push_subscriptions WHERE user_id=$1 AND id=$2),'')`, user, device).Scan(&endpoint)
			}
			if err == nil {
				JSON(w, 200, map[string]string{"publicKey": publicKey, "endpoint": endpoint})
				return
			}
		case http.MethodDelete:
			_, err = pool.Exec(ctx, "DELETE FROM push_subscriptions WHERE id=$1 AND user_id=$2", device, user)
			if err == nil {
				w.WriteHeader(204)
				return
			}
		case http.MethodPost:
			var sub webpush.Subscription
			if publicKey == "" || json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&sub) != nil || !push.Valid(sub) {
				Error(w, 400, "invalid_push", "Invalid push subscription.")
				return
			}
			var id uuid.UUID
			err = pool.QueryRow(ctx, `INSERT INTO push_subscriptions(user_id,endpoint,p256dh,auth) VALUES($1,$2,$3,$4)
 ON CONFLICT(endpoint) DO UPDATE SET auth=excluded.auth,p256dh=excluded.p256dh
 WHERE push_subscriptions.user_id=excluded.user_id RETURNING id`, user, sub.Endpoint, sub.Keys.P256dh, sub.Keys.Auth).Scan(&id)
			if err == nil {
				JSON(w, 200, map[string]string{"device": id.String()})
				return
			}
		}
		Error(w, 500, "push_unavailable", "Could not update push notifications.")
	}
}
