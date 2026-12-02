package database

import (
	"context"
	"database/sql"
	"fmt"
	"time"
)

// SeedDemoReviews adds a new demo video and fresh detections on each run
// so previously reviewed detections are preserved.
func SeedDemoReviews(db *sql.DB) error {
	return seedDemoReviewsRun(context.Background(), db)
}

func seedDemoReviewsRun(ctx context.Context, db *sql.DB) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	now := time.Now().UTC()
	stamp := now.Format("20060102-150405.000")
	key := fmt.Sprintf("demo-review-%s.mp4", stamp)
	title := fmt.Sprintf("วิดีโอตัวอย่างสำหรับตรวจเฟรม (%s)", now.In(time.FixedZone("ICT", 7*3600)).Format("15:04:05"))

	var videoID string
	err = tx.QueryRowContext(ctx, `
		INSERT INTO video_uploads (original_name, storage_key, size_bytes, status)
		VALUES ($1, $2, $3, 'processed')
		RETURNING id
	`, title, key, 1).Scan(&videoID)
	if err != nil {
		return fmt.Errorf("seed demo video: %w", err)
	}

	frames := []struct {
		offset     int64
		level      string
		confidence float64
		latitude   float64
		longitude  float64
		capturedAt time.Time
	}{
		{12000, "touching", 0.94, 13.7254, 100.5355, now},
		{31000, "near", 0.87, 13.7233, 100.5450, now.Add(1 * time.Second)},
		{54000, "touching", 0.91, 13.7284, 100.5557, now.Add(2 * time.Second)},
	}

	for _, frame := range frames {
		_, err = tx.ExecContext(ctx, `
			INSERT INTO detections
				(video_id, frame_offset_ms, risk_level, confidence, camera_latitude, camera_longitude, captured_at)
			VALUES ($1, $2, $3, $4, $5, $6, $7)
		`, videoID, frame.offset, frame.level, frame.confidence, frame.latitude, frame.longitude, frame.capturedAt)
		if err != nil {
			return fmt.Errorf("seed demo frame: %w", err)
		}
	}

	return tx.Commit()
}