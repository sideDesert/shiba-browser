package migrations

import (
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"

	"shiba/internal/testutil"
)

func TestCallAdmissionsStartup(t *testing.T) {
	ctx := t.Context()
	db := testutil.GetTestDB(t)
	cfg := db.Config()
	db.Close()
	cfg.MaxConns = 1
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	if _, err := pool.Exec(ctx, "CREATE TEMP TABLE call_participants(id int); INSERT INTO call_participants VALUES (1)"); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if err := EnsureCallAdmissions(ctx, pool); err != nil {
			t.Fatal(err)
		}
	}
	var unchanged bool
	if err := pool.QueryRow(ctx, "SELECT admission_id IS NULL FROM pg_temp.call_participants WHERE id=1").Scan(&unchanged); err != nil || !unchanged {
		t.Fatalf("legacy participant was changed: %v", err)
	}
	if _, err := pool.Exec(ctx, "ALTER TABLE pg_temp.call_participants ALTER admission_id SET DEFAULT gen_random_uuid()"); err != nil {
		t.Fatal(err)
	}
	if err := EnsureCallAdmissions(ctx, pool); err == nil {
		t.Fatal("incompatible admission column accepted")
	}
}
