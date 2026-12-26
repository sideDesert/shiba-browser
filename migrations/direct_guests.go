package migrations

import (
	"context"
	_ "embed"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

//go:embed 014_direct_guests.up.sql
var directGuests string

func EnsureDirectGuests(ctx context.Context, pool *pgxpool.Pool) error {
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(hashtext('shiba.direct_guests'))"); err != nil {
			return err
		}
		var ready bool
		if err := tx.QueryRow(ctx, "SELECT to_regclass('direct_guests') IS NOT NULL AND to_regclass('direct_guests_user') IS NOT NULL").Scan(&ready); err != nil || ready {
			return err
		}
		_, err := tx.Exec(ctx, directGuests)
		return err
	})
}
