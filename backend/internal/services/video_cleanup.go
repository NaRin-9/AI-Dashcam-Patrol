package services

import (
	"database/sql"
	"errors"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/lib/pq"
)

// RunVideoCleanup retries incomplete deletions on startup and every hour.
func RunVideoCleanup(db *sql.DB, dir string) {
	for {
		if err := cleanExpiredVideos(db, dir); err != nil {
			log.Printf("video cleanup: %v", err)
		}
		time.Sleep(time.Hour)
	}
}

var videoKey = regexp.MustCompile(`^video-[0-9]+\.(mp4|mov)$`)
var frameKey = regexp.MustCompile(`^[a-zA-Z0-9_-]+/[a-zA-Z0-9_-]+\.jpg$`)

// CleanExpiredVideos removes files for videos deleted past the retention window.
func CleanExpiredVideos(db *sql.DB, dir string) error {
	return cleanExpiredVideos(db, dir)
}

func cleanExpiredVideos(db *sql.DB, dir string) error {
	root, err := os.OpenRoot(dir)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	defer root.Close()

	// A frame can be both the main image and an evidence image. A confirmed
	// reference in either place protects that file from deletion.
	rows, err := db.Query(`
		SELECT v.id, v.storage_key, ARRAY(
			SELECT f.key FROM detections d
			CROSS JOIN LATERAL (
				SELECT d.frame_storage_key AS key UNION ALL
				SELECT e.frame_storage_key FROM detection_evidence e WHERE e.detection_id=d.id
			) f
			WHERE d.video_id=v.id AND f.key IS NOT NULL AND f.key <> ''
			GROUP BY f.key
			HAVING bool_and(d.risk_case_id IS NULL AND NOT EXISTS (
				SELECT 1 FROM detection_reviews r WHERE r.detection_id=d.id AND r.decision='confirmed'))
		)
		FROM video_uploads v
		WHERE v.deleted_at <= now() - interval '1440 hours' AND v.files_cleaned_at IS NULL`)
	if err != nil {
		return err
	}
	defer rows.Close()
	var cleaned []string
	for rows.Next() {
		var id, video string
		var frames []string
		if err := rows.Scan(&id, &video, pq.Array(&frames)); err != nil {
			return err
		}
		if err := removeVideoFiles(root, id, video, frames); err != nil {
			log.Printf("video cleanup %s: %v", id, err)
			continue
		}
		cleaned = append(cleaned, id)
	}
	if err := rows.Err(); err != nil || len(cleaned) == 0 {
		return err
	}
	_, err = db.Exec(`UPDATE video_uploads SET files_cleaned_at=now()
		WHERE id=ANY($1::uuid[]) AND deleted_at IS NOT NULL AND files_cleaned_at IS NULL`, pq.Array(cleaned))
	return err
}

func removeVideoFiles(root *os.Root, id, video string, frames []string) error {
	if !videoKey.MatchString(video) {
		return fmt.Errorf("unexpected video key")
	}
	for _, key := range frames {
		relative, ok := strings.CutPrefix(key, "frames/"+id+"/")
		if !ok || !frameKey.MatchString(relative) {
			return fmt.Errorf("unexpected frame key")
		}
	}
	for _, key := range append(frames, video) {
		if err := root.Remove(filepath.FromSlash(key)); err != nil && !errors.Is(err, os.ErrNotExist) {
			return err
		}
	}
	return nil
}
