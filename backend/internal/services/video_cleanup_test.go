package services

import (
	"database/sql"
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func TestVideoCleanup(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_DSN")
	if dsn == "" {
		t.Skip("set TEST_DATABASE_DSN for PostgreSQL tests")
	}
	db, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	db.SetMaxOpenConns(1)
	dir := t.TempDir()
	const id = "00000000-0000-0000-0000-000000000001"
	const base = "frames/" + id + "/overlap-near-v2/"
	_, err = db.Exec(`
		CREATE TEMP TABLE video_uploads AS
		SELECT gen_random_uuid() id, 'video-'||n||'.mp4' storage_key,
			CASE n WHEN 1 THEN now()-interval '60 days' WHEN 2 THEN now()-interval '59 days' END deleted_at,
			NULL::timestamptz files_cleaned_at FROM generate_series(1,3) n;
		UPDATE video_uploads SET id='` + id + `' WHERE storage_key='video-1.mp4';
		CREATE TEMP TABLE detections AS
		SELECT n AS id, '` + id + `'::uuid AS video_id, CASE WHEN n=1 THEN 10 END risk_case_id,
			'` + base + `'||n||'-wire.jpg' frame_storage_key FROM generate_series(1,3) n;
		CREATE TEMP TABLE detection_reviews AS SELECT 1 detection_id, 'confirmed'::text decision
			UNION ALL SELECT 3,'rejected';
		CREATE TEMP TABLE detection_evidence AS SELECT id AS detection_id,
			'` + base + `'||id||'-pole.jpg' frame_storage_key FROM detections
			UNION ALL SELECT 2,'` + base + `1-wire.jpg';`)
	if err != nil {
		t.Fatal(err)
	}
	keep := []string{"video-2.mp4", "video-3.mp4", base + "1-wire.jpg", base + "1-pole.jpg", "risk-case-photos/case-proof.jpg"}
	remove := []string{"video-1.mp4", base + "2-wire.jpg", base + "2-pole.jpg", base + "3-wire.jpg", base + "3-pole.jpg"}
	for _, key := range append(keep, remove...) {
		path := filepath.Join(dir, key)
		if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte("test"), 0600); err != nil {
			t.Fatal(err)
		}
	}
	// A bad evidence key must leave the entire clip untouched and retryable.
	if _, err := db.Exec("INSERT INTO detection_evidence VALUES (2, 'frames/other/v1/1.jpg')"); err != nil {
		t.Fatal(err)
	}
	if err := cleanExpiredVideos(db, dir); err != nil {
		t.Fatal(err)
	}
	var markedEarly bool
	if err := db.QueryRow("SELECT files_cleaned_at IS NOT NULL FROM video_uploads WHERE id=$1", id).Scan(&markedEarly); err != nil || markedEarly {
		t.Fatal(markedEarly, err)
	}
	for _, key := range remove {
		if _, err := os.Stat(filepath.Join(dir, key)); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := db.Exec("DELETE FROM detection_evidence WHERE frame_storage_key='frames/other/v1/1.jpg'"); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if err := cleanExpiredVideos(db, dir); err != nil {
			t.Fatal(err)
		}
	}
	for _, key := range keep {
		if _, err := os.Stat(filepath.Join(dir, key)); err != nil {
			t.Error(err)
		}
	}
	for _, key := range remove {
		if _, err := os.Stat(filepath.Join(dir, key)); !errors.Is(err, os.ErrNotExist) {
			t.Errorf("expected removal of %s, got %v", key, err)
		}
	}
	var marked string
	if err := db.QueryRow("SELECT id FROM video_uploads WHERE files_cleaned_at IS NOT NULL").Scan(&marked); err != nil || marked != id {
		t.Fatal(marked, err)
	}
}

func TestCleanupRejectsUnrelatedPaths(t *testing.T) {
	root, err := os.OpenRoot(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer root.Close()
	for _, key := range []string{"../test.jpg", "frames/other/v1/1.jpg", "frames/own/../1.jpg", "risk-case-photos/case.jpg"} {
		if removeVideoFiles(root, "own", "video-1.mov", []string{key}) == nil {
			t.Errorf("accepted unrelated path %s", key)
		}
	}
}
