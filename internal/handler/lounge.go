package handler

import (
	"context"
	"errors"
	"io"
	"net/http"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"shiba/internal/middleware"
)

type Lounge struct{ Pool *pgxpool.Pool }

func loungeUser(w http.ResponseWriter, r *http.Request) (uuid.UUID, bool) {
	w.Header().Set("Cache-Control", "private, no-store")
	raw, ok := middleware.GetUserID(r.Context())
	id, err := uuid.Parse(raw)
	if !ok || err != nil {
		w.WriteHeader(401)
		return uuid.Nil, false
	}
	return id, true
}

func (l Lounge) Icons(w http.ResponseWriter, r *http.Request) {
	user, ok := loungeUser(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	if r.Method == http.MethodPatch {
		var body struct {
			Icon *string `json:"icon"`
		}
		if !decodeJSON(w, r, &body) {
			return
		}
		if body.Icon == nil {
			w.WriteHeader(400)
			return
		}
		switch *body.Icon {
		case "", "maya", "theo", "nina", "star", "flower", "leaf":
		default:
			w.WriteHeader(400)
			return
		}
		result, err := l.Pool.Exec(ctx, "UPDATE users SET lounge_icon=$2 WHERE id=$1", user, *body.Icon)
		if err != nil {
			w.WriteHeader(500)
			return
		}
		if result.RowsAffected() != 1 {
			w.WriteHeader(404)
			return
		}
		JSON(w, 200, body)
		return
	}
	raw := strings.Split(r.URL.Query().Get("ids"), ",")
	if len(raw) > 100 {
		w.WriteHeader(400)
		return
	}
	ids := make([]uuid.UUID, len(raw))
	for i, s := range raw {
		id, err := uuid.Parse(s)
		if err != nil {
			w.WriteHeader(400)
			return
		}
		ids[i] = id
	}
	rows, err := l.Pool.Query(ctx, "SELECT id::text,lounge_icon FROM users WHERE id=ANY($1) AND lounge_icon<>''", ids)
	if err != nil {
		w.WriteHeader(500)
		return
	}
	defer rows.Close()
	icons := map[string]string{}
	for rows.Next() {
		var id, icon string
		if rows.Scan(&id, &icon) != nil {
			w.WriteHeader(500)
			return
		}
		icons[id] = icon
	}
	if rows.Err() != nil {
		w.WriteHeader(500)
		return
	}
	JSON(w, 200, icons)
}

func (l Lounge) Images(w http.ResponseWriter, r *http.Request) {
	user, ok := loungeUser(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	q := r.URL.Query()
	if r.Method == http.MethodPost {
		target, err := uuid.Parse(q.Get("target"))
		if err != nil || (q.Get("kind") != "group" && q.Get("kind") != "direct") {
			w.WriteHeader(400)
			return
		}
		data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 524288))
		if err != nil || len(data) < 12 || http.DetectContentType(data) != "image/webp" {
			w.WriteHeader(400)
			return
		}
		id, err := l.upload(ctx, user, target, q.Get("kind") == "group", data)
		if errors.Is(err, pgx.ErrNoRows) {
			w.WriteHeader(403)
			return
		}
		if err != nil {
			w.WriteHeader(500)
			return
		}
		JSON(w, 201, map[string]uuid.UUID{"id": id})
		return
	}
	id, err := uuid.Parse(q.Get("id"))
	if err != nil {
		w.WriteHeader(404)
		return
	}
	var data []byte
	err = l.Pool.QueryRow(ctx, `
 SELECT i.webp FROM lounge_images i WHERE i.id=$1 AND (
 EXISTS (SELECT 1 FROM chat_messages m JOIN chatroom_members c ON c.chatroom_id=m.chatroom_id
 WHERE m.id=i.room_message AND NOT m.is_deleted AND c.user_id=$2 AND NOT c.is_banned)
 OR (i.direct_message IS NOT NULL AND $2 IN (i.owner_id,i.peer_id)
 AND EXISTS (SELECT 1 FROM friendships WHERE user_id=i.owner_id AND friend_id=i.peer_id)))`, id, user).Scan(&data)
	if errors.Is(err, pgx.ErrNoRows) {
		w.WriteHeader(404)
		return
	}
	if err != nil {
		w.WriteHeader(500)
		return
	}
	w.Header().Set("Content-Type", "image/webp")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cross-Origin-Resource-Policy", "same-origin")
	w.Write(data)
}

func (l Lounge) upload(ctx context.Context, user, target uuid.UUID, group bool, data []byte) (uuid.UUID, error) {
	var id uuid.UUID
	_, err := l.Pool.Exec(ctx, `DELETE FROM lounge_images WHERE room_message IS NULL AND direct_message IS NULL AND uploaded_at < now()-interval '24 hours'`)
	if err != nil {
		return id, err
	}
	err = l.Pool.QueryRow(ctx, `INSERT INTO lounge_images(owner_id,room_id,peer_id,webp)
 SELECT $1,CASE WHEN $3 THEN $2::uuid END,CASE WHEN NOT $3 THEN $2::uuid END,$4
 WHERE CASE WHEN $3 THEN EXISTS(SELECT 1 FROM chatroom_members WHERE user_id=$1 AND chatroom_id=$2 AND NOT is_banned)
 ELSE EXISTS(SELECT 1 FROM friendships WHERE user_id=$1 AND friend_id=$2) END RETURNING id`, user, target, group, data).Scan(&id)
	return id, err
}
