package repository

import (
	"context"
	"time"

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
	Visible      int       `json:"visible"`
}

// The poll, panel and dismissal authorization share the same recipient and visibility rules.
const notificationSources = `
 WITH sources(kind,target,name,id,created_at,author_id,content) AS (
   SELECT 'direct', f.friend_id, u.display_name, m.id, m.created_at, m.sender_id, m.content
   FROM friendships f JOIN users u ON u.id=f.friend_id
   JOIN direct_messages m ON m.recipient_id=f.user_id AND m.sender_id=f.friend_id
   WHERE f.user_id=$1 AND (m.created_at,m.id) > (f.read_through,f.read_message_id)
   UNION ALL
   SELECT 'group', r.id, r.name, m.id, m.created_at, m.user_id, m.content
   FROM chatroom_members c JOIN chatrooms r ON r.id=c.chatroom_id
   JOIN chat_messages m ON m.chatroom_id=c.chatroom_id
   WHERE c.user_id=$1 AND NOT c.is_banned AND NOT m.is_deleted AND m.user_id<>$1
     AND (m.created_at,m.id) > (c.read_through,c.read_message_id)
     AND NOT EXISTS (SELECT 1 FROM message_read_receipts rr WHERE rr.user_id=$1 AND rr.message_id=m.id)
   UNION ALL
   SELECT 'request',u.id,u.display_name,f.id,f.created_at,u.id,''
   FROM friend_requests f JOIN users u ON u.id=f.from_user_id
   WHERE f.to_user_id=$1 AND f.status='pending'
 ), notices AS (
   SELECT s.*, d.item_id IS NULL AS visible
   FROM sources s LEFT JOIN notification_dismissals d
     ON d.user_id=$1 AND d.kind=s.kind AND d.item_id=s.id
 )`

const isInvite = `kind='direct' AND starts_with(content, $2 || '/join/') AND
       substring(content FROM length($2) + 7) ~ '^[A-Za-z0-9_-]{1,64}$'`

func (n Notifications) List(ctx context.Context, user uuid.UUID, origin string) ([]Notification, error) {
	rows, err := n.Pool.Query(ctx, notificationSources+`,
 threads AS (
   SELECT DISTINCT ON (kind,target) kind,target,name,id,
     count(*) OVER thread, count(*) FILTER (WHERE invite) OVER thread, invite,
     count(*) FILTER (WHERE visible) OVER thread
   FROM (SELECT kind,target,name,id,created_at,visible, `+isInvite+` AS invite FROM notices) items
   WINDOW thread AS (PARTITION BY kind,target)
   ORDER BY kind,target,created_at DESC,id DESC
 )
 SELECT * FROM threads ORDER BY kind,target`, user, origin)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[Notification])
}

type NotificationItem struct {
	Kind      string    `json:"kind"`
	Target    uuid.UUID `json:"target"`
	Name      string    `json:"name"`
	ID        uuid.UUID `json:"id"`
	CreatedAt time.Time `json:"createdAt"`
	Author    string    `json:"author"`
	Preview   string    `json:"preview"`
	Invite    bool      `json:"invite"`
}

func (n Notifications) Panel(ctx context.Context, user uuid.UUID, origin string, before *time.Time, id uuid.UUID) ([]NotificationItem, error) {
	rows, err := n.Pool.Query(ctx, notificationSources+`,
 page AS (
   SELECT * FROM notices WHERE visible AND ($3::timestamptz IS NULL OR (created_at,id)<($3,$4))
   ORDER BY created_at DESC,id DESC LIMIT 50
 )
 SELECT kind,target,name,p.id,p.created_at,u.display_name,left(content,180),`+isInvite+`
 FROM page p JOIN users u ON u.id=p.author_id ORDER BY p.created_at DESC,p.id DESC`, user, origin, before, id)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[NotificationItem])
}

// Anchor bulk clears to the newest displayed item so later arrivals survive the request.
func (n Notifications) Dismiss(ctx context.Context, user uuid.UUID, kind string, id uuid.UUID, scope string) (uuid.UUID, error) {
	batch := uuid.New()
	_, err := n.Pool.Exec(ctx, notificationSources+`,
 anchor AS (SELECT * FROM notices WHERE kind=$2 AND id=$3 AND visible)
 INSERT INTO notification_dismissals(user_id,kind,item_id,batch_id)
 SELECT $1,n.kind,n.id,$5 FROM notices n CROSS JOIN anchor a
 WHERE n.visible AND (n.created_at,n.id)<=(a.created_at,a.id)
   AND (($4='item' AND n.kind=a.kind AND n.id=a.id)
     OR ($4='stack' AND n.kind=a.kind AND (a.kind='request' OR n.target=a.target))
     OR $4='all')
 ON CONFLICT DO NOTHING`, user, kind, id, scope, batch)
	return batch, err
}

func (n Notifications) Undo(ctx context.Context, user, batch uuid.UUID) error {
	_, err := n.Pool.Exec(ctx, `DELETE FROM notification_dismissals WHERE user_id=$1 AND batch_id=$2`, user, batch)
	return err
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

// PushTarget checks current membership, read receipts and dismissals at delivery time.
func (n Notifications) PushTarget(ctx context.Context, user uuid.UUID, kind string, item uuid.UUID) (uuid.UUID, error) {
	var target uuid.UUID
	err := n.Pool.QueryRow(ctx, notificationSources+`
 SELECT target FROM notices WHERE kind=$2 AND id=$3 AND visible`, user, kind, item).Scan(&target)
	return target, err
}
