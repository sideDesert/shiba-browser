package database

import (
	"context"
	"os"
	"testing"
	"time"
)

func getTestDatabaseURL(t *testing.T) string {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		url = "postgres://postgres:postgres@localhost:5432/shiba_test?sslmode=disable"
	}
	return url
}

func TestNew_Success(t *testing.T) {
	url := getTestDatabaseURL(t)

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	db, err := New(ctx, url)
	if err != nil {
		t.Skipf("Skipping test, database not available: %v", err)
	}
	defer db.Close()

	if db.Pool == nil {
		t.Error("expected non-nil pool")
	}
}

func TestNew_InvalidURL(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	_, err := New(ctx, "invalid-url")
	if err == nil {
		t.Error("expected error for invalid URL")
	}
}

func TestNew_ConnectionError(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	// Try to connect to a non-existent server
	_, err := New(ctx, "postgres://user:pass@localhost:59999/db?sslmode=disable")
	if err == nil {
		t.Error("expected error for connection failure")
	}
}

func TestDB_Close(t *testing.T) {
	url := getTestDatabaseURL(t)

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	db, err := New(ctx, url)
	if err != nil {
		t.Skipf("Skipping test, database not available: %v", err)
	}

	// Close should not panic
	db.Close()

	// Pool should be closed after Close()
	// Attempting to use the pool after close should fail
	err = db.Pool.Ping(ctx)
	if err == nil {
		t.Error("expected error when pinging closed pool")
	}
}

func TestDB_Ping(t *testing.T) {
	url := getTestDatabaseURL(t)

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	db, err := New(ctx, url)
	if err != nil {
		t.Skipf("Skipping test, database not available: %v", err)
	}
	defer db.Close()

	// Ping should succeed
	err = db.Pool.Ping(ctx)
	if err != nil {
		t.Errorf("ping failed: %v", err)
	}
}

func TestDB_Query(t *testing.T) {
	url := getTestDatabaseURL(t)

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	db, err := New(ctx, url)
	if err != nil {
		t.Skipf("Skipping test, database not available: %v", err)
	}
	defer db.Close()

	// Execute a simple query
	var result int
	err = db.Pool.QueryRow(ctx, "SELECT 1").Scan(&result)
	if err != nil {
		t.Errorf("query failed: %v", err)
	}

	if result != 1 {
		t.Errorf("expected 1, got %d", result)
	}
}

func TestDB_PoolStats(t *testing.T) {
	url := getTestDatabaseURL(t)

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	db, err := New(ctx, url)
	if err != nil {
		t.Skipf("Skipping test, database not available: %v", err)
	}
	defer db.Close()

	stats := db.Pool.Stat()
	if stats == nil {
		t.Error("expected non-nil stats")
	}

	// Total connections should be at least 1 (from the ping during New)
	if stats.TotalConns() < 1 {
		t.Errorf("expected at least 1 connection, got %d", stats.TotalConns())
	}
}
