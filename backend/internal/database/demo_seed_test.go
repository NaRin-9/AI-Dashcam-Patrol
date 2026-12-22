package database_test

import (
	"database/sql"
	"strings"
	"testing"

	"ai-dashcam-patrol/backend/internal/database"
	"github.com/google/uuid"
	"golang.org/x/crypto/bcrypt"
)

func TestSeedDemoAccounts_ValidatesPassword(t *testing.T) {
	for _, password := range []string{"", "short", strings.Repeat("a", 73)} {
		if err := database.SeedDemoAccounts(nil, password); err == nil {
			t.Fatal("expected invalid password to be rejected")
		}
	}
}

func TestSeedDemoAccounts_IdempotentOnIsolatedSchema(t *testing.T) {
	db, err := sql.Open("postgres", database.LockedTestDatabaseDSN(t))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	db.SetMaxOpenConns(1)
	schema := "demo_seed_" + strings.ReplaceAll(uuid.NewString(), "-", "")
	if _, err := db.Exec(`CREATE SCHEMA ` + schema); err != nil {
		t.Fatal(err)
	}
	defer db.Exec(`DROP SCHEMA ` + schema + ` CASCADE`)
	if _, err := db.Exec(`SET search_path TO ` + schema); err != nil {
		t.Fatal(err)
	}
	if err := database.Migrate(db); err != nil {
		t.Fatal(err)
	}
	const password = "TestDemoPassword123!"
	if err := database.SeedDemoAccounts(db, password); err != nil {
		t.Fatal(err)
	}
	if err := database.SeedDemoAccounts(db, "DifferentPassword123!"); err != nil {
		t.Fatal(err)
	}
	var count int
	if err := db.QueryRow(`SELECT count(*) FROM users`).Scan(&count); err != nil || count != 3 {
		t.Fatalf("expected 3 demo users, got %d (err=%v)", count, err)
	}
	for _, role := range []string{"user", "admin", "superadmin"} {
		var actualRole, hash string
		if err := db.QueryRow(`SELECT r.name, u.password_hash FROM users u JOIN roles r ON r.id=u.role_id WHERE u.username=$1`, "demo_"+role).Scan(&actualRole, &hash); err != nil {
			t.Fatal(err)
		}
		if actualRole != role || bcrypt.CompareHashAndPassword([]byte(hash), []byte(password)) != nil {
			t.Fatalf("incorrect role or changed password for demo_%s", role)
		}
	}
}
