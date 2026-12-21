package routes_test

import (
	"database/sql"
	"os"
	"testing"

	"ai-dashcam-patrol/backend/internal/database"
	"github.com/google/uuid"
)

func TestMigrationTwiceOnEmptySchema(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_DSN")
	if dsn == "" {
		t.Skip("set TEST_DATABASE_DSN to run PostgreSQL integration tests")
	}
	db, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	db.SetMaxOpenConns(1)
	schema := "it_" + uuid.NewString()[:8]
	if _, err := db.Exec(`CREATE SCHEMA ` + schema); err != nil {
		t.Fatal(err)
	}
	defer db.Exec(`DROP SCHEMA ` + schema + ` CASCADE`)
	if _, err := db.Exec(`SET search_path TO ` + schema); err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 2; i++ {
		if err := database.Migrate(db); err != nil {
			t.Fatalf("migration %d: %v", i+1, err)
		}
	}
	var count int
	if err := db.QueryRow(`SELECT count(*) FROM roles`).Scan(&count); err != nil || count != 3 {
		t.Fatalf("roles: %d %v", count, err)
	}
	if err := db.QueryRow(`SELECT count(*) FROM pg_trigger WHERE tgrelid='video_uploads'::regclass AND tgname='video_status_changed'`).Scan(&count); err != nil || count != 1 {
		t.Fatalf("trigger: %d %v", count, err)
	}
}

// The first migration is performed by openTestDB; repeat it with and without
// application data to catch statements that are not safe on an existing schema.
func TestMigrationIdempotencyWithData(t *testing.T) {
	db := openTestDB(t)
	if err := database.Migrate(db); err != nil {
		t.Fatalf("second migration on schema: %v", err)
	}
	user := seedUser(t, db, "user")
	if err := database.Migrate(db); err != nil {
		t.Fatalf("migration with data: %v", err)
	}
	var count int
	if err := db.QueryRow(`SELECT count(*) FROM users WHERE id=$1`, user.ID).Scan(&count); err != nil || count != 1 {
		t.Fatalf("user after migration: count=%d err=%v", count, err)
	}
	if err := db.QueryRow(`SELECT count(*) FROM pg_trigger WHERE tgrelid='video_uploads'::regclass AND NOT tgisinternal`).Scan(&count); err != nil || count == 0 {
		t.Fatalf("video triggers after migration: count=%d err=%v", count, err)
	}
}
