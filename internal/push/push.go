package push

import (
	"context"
	"crypto/ecdh"
	"encoding/base64"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	webpush "github.com/SherClockHolmes/webpush-go"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"shiba/internal/repository"
)

type Sender struct {
	pool    *pgxpool.Pool
	options webpush.Options
}

func New(pool *pgxpool.Pool, private, contact string) (*Sender, error) {
	if private == "" && contact == "" {
		return &Sender{pool: pool}, nil
	}
	raw, err := base64.RawURLEncoding.DecodeString(private)
	if err != nil {
		return nil, errors.New("invalid VAPID_PRIVATE_KEY")
	}
	key, err := ecdh.P256().NewPrivateKey(raw)
	if err != nil || contact == "" {
		return nil, errors.New("set VAPID_PRIVATE_KEY and VAPID_CONTACT together with a valid P-256 key")
	}
	return &Sender{pool: pool, options: webpush.Options{
		VAPIDPrivateKey: private, VAPIDPublicKey: base64.RawURLEncoding.EncodeToString(key.PublicKey().Bytes()),
		Subscriber: strings.TrimPrefix(contact, "mailto:"), TTL: 300,
		HTTPClient: &http.Client{Timeout: 8 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }},
	}}, nil
}

func (s *Sender) PublicKey() string { return s.options.VAPIDPublicKey }

// Only send to browser push providers. Endpoints are supplied by untrusted clients.
func Valid(sub webpush.Subscription) bool {
	u, err := url.Parse(sub.Endpoint)
	if err != nil || len(sub.Endpoint) > 2048 || u.Scheme != "https" || u.User != nil || u.Fragment != "" || u.Path == "" {
		return false
	}
	switch u.Host {
	case "fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com":
	default:
		if !strings.HasSuffix(u.Host, ".notify.windows.com") && !strings.HasSuffix(u.Host, ".push.apple.com") {
			return false
		}
	}
	auth, err := base64.RawURLEncoding.DecodeString(sub.Keys.Auth)
	if err != nil || len(auth) != 16 {
		return false
	}
	pub, err := base64.RawURLEncoding.DecodeString(sub.Keys.P256dh)
	if err != nil {
		return false
	}
	_, err = ecdh.P256().NewPublicKey(pub)
	return err == nil
}

type job struct {
	id                 int64
	device, user, item uuid.UUID
	kind               string
	attempts           int
	expired            bool
	sub                webpush.Subscription
}

// Lease in one statement so replicas can send without holding database connections during HTTP.
func (s *Sender) claim(ctx context.Context) ([]job, error) {
	rows, err := s.pool.Query(ctx, `
    WITH batch AS (
        SELECT id FROM push_outbox WHERE due <= now()
        ORDER BY due LIMIT 16 FOR UPDATE SKIP LOCKED
    )
    UPDATE push_outbox o SET due=now()+interval '30 seconds', attempts=attempts+1
    FROM batch b, push_subscriptions s WHERE o.id=b.id AND s.id=o.subscription_id
    RETURNING o.id,s.id,s.user_id,o.item_id,o.kind,o.attempts,
              o.created_at < now()-interval '5 minutes',s.endpoint,s.p256dh,s.auth`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (job, error) {
		var j job
		err := r.Scan(&j.id, &j.device, &j.user, &j.item, &j.kind, &j.attempts, &j.expired,
			&j.sub.Endpoint, &j.sub.Keys.P256dh, &j.sub.Keys.Auth)
		return j, err
	})
}

func (s *Sender) Run(ctx context.Context, logger *log.Logger) {
	if s.PublicKey() == "" {
		return
	}
	ticker := time.NewTicker(time.Second)
	defer ticker.Stop()
	for ctx.Err() == nil {
		jobs, err := s.claim(ctx)
		if err != nil && ctx.Err() == nil {
			logger.Print("push queue unavailable")
		}
		var batch sync.WaitGroup
		for _, j := range jobs {
			batch.Go(func() {
				if err := s.deliver(ctx, j); err != nil && ctx.Err() == nil {
					// Provider errors can include secret endpoint URLs.
					logger.Printf("push delivery failed (job %d, attempt %d)", j.id, j.attempts)
				}
			})
		}
		batch.Wait()
		if len(jobs) == 16 {
			continue
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (s *Sender) deliver(ctx context.Context, j job) error {
	finish := func() error {
		_, err := s.pool.Exec(ctx, "DELETE FROM push_outbox WHERE id=$1", j.id)
		return err
	}
	if j.expired || j.attempts > 5 {
		return finish()
	}
	target, err := (repository.Notifications{Pool: s.pool}).PushTarget(ctx, j.user, j.kind, j.item)
	if errors.Is(err, pgx.ErrNoRows) {
		return finish()
	}
	if err != nil {
		return err
	}
	body, _ := json.Marshal(map[string]string{"kind": j.kind, "target": target.String(), "id": j.item.String()})
	options := s.options
	res, err := webpush.SendNotificationWithContext(ctx, body, &j.sub, &options)
	if err != nil {
		return err
	}
	res.Body.Close()
	if res.StatusCode == http.StatusGone || res.StatusCode == http.StatusNotFound {
		_, err = s.pool.Exec(ctx, "DELETE FROM push_subscriptions WHERE id=$1", j.device)
		return err
	}
	if res.StatusCode >= 300 {
		return errors.New("push provider rejected delivery")
	}
	return finish()
}
