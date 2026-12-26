package migrations

import (
	"context"
	"testing"

	"shiba/internal/testutil"
)

func TestDirectGuestStartup(t *testing.T) {
	pool := testutil.GetTestDB(t)
	defer pool.Close()
	ctx := context.Background()
	results := make(chan error, 3)
	for range 3 {
		go func() { results <- EnsureDirectGuests(ctx, pool) }()
	}
	for range 3 {
		if err := <-results; err != nil {
			t.Fatal(err)
		}
	}
	if _, err := pool.Exec(ctx, "SELECT session_id,call_id,inviter,guest,expires_at FROM direct_guests LIMIT 0"); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, directGuests); err != nil {
		t.Fatal(err)
	}
}
