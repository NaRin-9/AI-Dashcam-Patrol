package database_test

import (
	"database/sql"
	"strings"
	"testing"

	"ai-dashcam-patrol/backend/internal/database"
	"github.com/google/uuid"
	_ "github.com/lib/pq"
	"golang.org/x/crypto/bcrypt"
)

func TestValidateTestDatabaseDSN_BlocksNonTestDatabases(t *testing.T) {
	if err := database.ValidateTestDatabaseDSN("postgres://postgres:postgres@127.0.0.1:5432/dashcam_patrol_test?sslmode=disable"); err != nil {
		t.Fatalf("expected *_test database to be accepted, got %v", err)
	}
	for _, unsafe := range []string{
		"postgres://postgres:postgres@127.0.0.1:5432/dashcam_patrol?sslmode=disable",
		"postgres://postgres:postgres@127.0.0.1:5432/?sslmode=disable",
		"postgres://postgres:postgres@127.0.0.1:5432/production",
	} {
		if err := database.ValidateTestDatabaseDSN(unsafe); err == nil {
			t.Fatalf("expected unsafe DSN %q to be rejected", unsafe)
		}
	}
}

func TestSeedSuperadmin_ValidatesInputsBeforeQueryingDB(t *testing.T) {
	cases := []struct {
		name     string
		username string
		email    string
		password string
	}{
		{"empty username", "", "admin@example.test", "ValidPass123!"},
		{"empty email", "superadmin", "", "ValidPass123!"},
		{"password shorter than 8 chars", "superadmin", "admin@example.test", "short7"},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			err := database.SeedSuperadmin(nil, tc.username, tc.email, tc.password)
			if err == nil || !strings.Contains(err.Error(), "SUPERADMIN_") {
				t.Fatalf("expected configuration validation error, got %v", err)
			}
		})
	}
}

func TestSeedSuperadmin_IdempotentOnIsolatedSchema(t *testing.T) {
	dsn := database.LockedTestDatabaseDSN(t)
	db, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatalf("open db: %v", err)
	}
	defer db.Close()
	db.SetMaxOpenConns(1)

	schema := "seed_it_" + strings.ReplaceAll(uuid.NewString()[:8], "-", "")
	if _, err := db.Exec(`CREATE SCHEMA ` + schema); err != nil {
		t.Fatalf("create schema: %v", err)
	}
	defer db.Exec(`DROP SCHEMA ` + schema + ` CASCADE`)

	if _, err := db.Exec(`SET search_path TO ` + schema); err != nil {
		t.Fatalf("set search_path: %v", err)
	}
	if err := database.Migrate(db); err != nil {
		t.Fatalf("migrate: %v", err)
	}

	const (
		seedUser = "initial_superadmin"
		seedMail = "initial_superadmin@example.test"
		seedPass = "SuperSecret123!"
	)

	// First seed creates the initial superadmin.
	if err := database.SeedSuperadmin(db, seedUser, seedMail, seedPass); err != nil {
		t.Fatalf("first SeedSuperadmin: %v", err)
	}

	var count int
	var storedHash string
	if err := db.QueryRow(`SELECT COUNT(*), MAX(password_hash) FROM users WHERE role_id = 3 AND is_active = true`).Scan(&count, &storedHash); err != nil {
		t.Fatalf("query superadmin: %v", err)
	}
	if count != 1 {
		t.Fatalf("expected 1 active superadmin, got %d", count)
	}
	if err := bcrypt.CompareHashAndPassword([]byte(storedHash), []byte(seedPass)); err != nil {
		t.Fatalf("stored password hash mismatch: %v", err)
	}

	// Second seed with different credentials must be a no-op because an active superadmin already exists.
	if err := database.SeedSuperadmin(db, "another_super", "another@example.test", "AnotherPass123!"); err != nil {
		t.Fatalf("second SeedSuperadmin: %v", err)
	}
	if err := db.QueryRow(`SELECT COUNT(*) FROM users WHERE role_id = 3`).Scan(&count); err != nil || count != 1 {
		t.Fatalf("expected superadmin count to remain 1 after repeat seed, got %d (err=%v)", count, err)
	}
}
