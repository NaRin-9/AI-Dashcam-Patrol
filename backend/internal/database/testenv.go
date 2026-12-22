package database

import (
	"context"
	"database/sql"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/joho/godotenv"
)

var loadTestEnvOnce sync.Once

// LockedTestDatabaseDSN reserves the shared schema through fixture cleanup.
// Call once per test. Independent connections inside the test can still race.
func LockedTestDatabaseDSN(t testing.TB) string {
	t.Helper()
	dsn := TestDatabaseDSN(t)
	db, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	ctx, cancel := context.WithTimeout(t.Context(), 2*time.Minute)
	defer cancel()
	if _, err := db.ExecContext(ctx, `SELECT pg_advisory_lock(hashtext('ai-dashcam-patrol/test-fixtures'))`); err != nil {
		t.Fatalf("reserve shared test database: %v", err)
	}
	return dsn
}

// TestDatabaseDSN returns TEST_DATABASE_DSN from the environment or loads it once
// from backend/.env.test (git-ignored). Real environment variables always win.
// To protect production/dev data, it fails immediately if the target database name
// does not end with "_test".
func TestDatabaseDSN(t testing.TB) string {
	t.Helper()
	loadTestEnvOnce.Do(func() {
		if os.Getenv("TEST_DATABASE_DSN") != "" {
			return
		}
		for _, candidate := range []string{".env.test", "../.env.test", "../../.env.test", "backend/.env.test"} {
			if _, err := os.Stat(candidate); err == nil {
				_ = godotenv.Load(filepath.Clean(candidate))
				break
			}
		}
	})

	dsn := strings.TrimSpace(os.Getenv("TEST_DATABASE_DSN"))
	if dsn == "" {
		t.Skip("set TEST_DATABASE_DSN (or create backend/.env.test) to run PostgreSQL tests")
	}

	if err := ValidateTestDatabaseDSN(dsn); err != nil {
		t.Fatalf("unsafe TEST_DATABASE_DSN: %v", err)
	}
	return dsn
}

// ValidateTestDatabaseDSN ensures a DSN points strictly to a *_test database.
func ValidateTestDatabaseDSN(dsn string) error {
	parsed, err := url.Parse(dsn)
	if err != nil {
		return err
	}
	dbName := strings.TrimPrefix(parsed.Path, "/")
	if dbName == "" || !strings.HasSuffix(dbName, "_test") {
		return &unsafeTestDBError{dbName: dbName}
	}
	return nil
}

type unsafeTestDBError struct {
	dbName string
}

func (e *unsafeTestDBError) Error() string {
	if e.dbName == "" {
		return "database name is empty; TEST_DATABASE_DSN must target a *_test database (e.g. dashcam_patrol_test)"
	}
	return "database " + e.dbName + " does not end with _test; refusing to run destructive tests against a non-test database"
}
