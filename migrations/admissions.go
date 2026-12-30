package migrations

import (
	"context"
	_ "embed"
	"errors"
	"math/rand/v2"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

//go:embed 015_call_admissions.up.sql
var callAdmissions string

// Avoid queuing reads behind a pending schema lock during a rolling update.
func EnsureCallAdmissions(ctx context.Context, pool *pgxpool.Pool) error {
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	for {
		err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
			var compatible bool
			err := tx.QueryRow(ctx, `SELECT atttypid='uuid'::regtype AND NOT attnotnull AND NOT atthasdef
          FROM pg_attribute WHERE attrelid='call_participants'::regclass
          AND attname='admission_id' AND NOT attisdropped`).Scan(&compatible)
			if errors.Is(err, pgx.ErrNoRows) {
				if _, err = tx.Exec(ctx, "LOCK TABLE call_participants IN ACCESS EXCLUSIVE MODE NOWAIT"); err != nil {
					return err
				}
				_, err = tx.Exec(ctx, callAdmissions)
				return err
			}
			if err == nil && !compatible {
				return errors.New("incompatible call admission column")
			}
			return err
		})
		var lock *pgconn.PgError
		if !errors.As(err, &lock) || lock.Code != "55P03" {
			return err
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(100*time.Millisecond + rand.N(100*time.Millisecond)):
		}
	}
}
