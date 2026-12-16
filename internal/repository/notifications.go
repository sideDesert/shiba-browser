package repository

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Notifications struct{ Pool *pgxpool.Pool }

type Notification struct {
	Kind         string    `json:"kind"`
	Target       uuid.UUID `json:"target"`
	Name         string    `json:"name"`
	ID           uuid.UUID `json:"id"`
	Count        int       `json:"count"`
	Invites      int       `json:"invites"`
	LatestInvite bool      `json:"latestInvite"`
}

// Return one row per unread conversation and pending request, without message bodies.
func (n Notifications) List(ctx context.Context, user uuid.UUID, origin string) ([]Notification, error) {
	rows, err := n.Pool.Query(ctx, `
 WITH unread AS (
   SELECT 'direct' AS kind, f.friend_id AS target, u.display_name AS name, m.id, m.created_at,
     starts_with(m.content, $2 || '/join/') AND
       substring(m.content FROM length($2) + 7) ~ '^[A-Za-z0-9_-]{1,64}$' AS invite
   FROM friendships f JOIN users u ON u.id=f.friend_id
   JOIN direct_messages m ON m.recipient_id=f.user_id AND m.sender_id=f.friend_id
   WHERE f.user_id=$1 AND (m.created_at,m.id) > (f.read_through,f.read_message_id)
   UNION ALL
   SELECT 'group', r.id, r.name, m.id, m.created_at, false
   FROM chatroom_members c JOIN chatrooms r ON r.id=c.chatroom_id
   JOIN chat_messages m ON m.chatroom_id=c.chatroom_id
   WHERE c.user_id=$1 AND NOT c.is_banned AND NOT m.is_deleted AND m.user_id<>$1
     AND (m.created_at,m.id) > (c.read_through,c.read_message_id)
     AND NOT EXISTS (SELECT 1 FROM message_read_receipts rr WHERE rr.user_id=$1 AND rr.message_id=m.id)
 ), threads AS (
   SELECT DISTINCT ON (kind,target) kind,target,name,id,
     count(*) OVER thread, count(*) FILTER (WHERE invite) OVER thread, invite
   FROM unread WINDOW thread AS (PARTITION BY kind,target)
   ORDER BY kind,target,created_at DESC,id DESC
 )
 SELECT * FROM threads
 UNION ALL
 SELECT 'request',u.id,u.display_name,f.id,1,0,false
 FROM friend_requests f JOIN users u ON u.id=f.from_user_id
 WHERE f.to_user_id=$1 AND f.status='pending'
 ORDER BY 1,2`, user, origin)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[Notification])
}

// Only advance to a message delivered to this user. A late read cannot clear newer arrivals.
func (n Notifications) Read(ctx context.Context, user uuid.UUID, kind string, id uuid.UUID) error {
	var sql string
	switch kind {
	case "direct":
		sql = `UPDATE friendships f SET read_through=m.created_at,read_message_id=m.id
 FROM direct_messages m WHERE m.id=$2 AND f.user_id=$1 AND m.recipient_id=f.user_id AND m.sender_id=f.friend_id
 AND (m.created_at,m.id) > (f.read_through,f.read_message_id)`
	case "group":
		sql = `UPDATE chatroom_members c SET read_through=m.created_at,read_message_id=m.id
 FROM chat_messages m WHERE m.id=$2 AND c.user_id=$1 AND NOT c.is_banned AND m.chatroom_id=c.chatroom_id
 AND (m.created_at,m.id) > (c.read_through,c.read_message_id)`
	default:
		return pgx.ErrNoRows
	}
	_, err := n.Pool.Exec(ctx, sql, user, id)
	return err
}
