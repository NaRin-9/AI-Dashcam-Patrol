package database

import (
	"context"
	"database/sql"
	"fmt"
	"time"
)

// SeedDemoNotifications adds video records that produce different notification
// examples for the three demo accounts. Repeated runs replace the old examples.
func SeedDemoNotifications(db *sql.DB) error {
	ctx := context.Background()
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	// Keep referenced demo videos intact but hide them from the notification feed.
	if _, err := tx.ExecContext(ctx, `
		UPDATE video_uploads SET deleted_at = NOW()
		WHERE storage_key LIKE 'demo-notification-%' AND deleted_at IS NULL
	`); err != nil {
		return fmt.Errorf("hide old demo notifications: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `
		DELETE FROM video_uploads v
		WHERE v.storage_key LIKE 'demo-notification-%'
		AND NOT EXISTS (SELECT 1 FROM detections d WHERE d.video_id = v.id)
	`); err != nil {
		return fmt.Errorf("remove old demo notifications: %w", err)
	}

	type demoVideo struct {
		role, name, status string
		sizeBytes          int64
		createdAgo         time.Duration
		processedAgo       time.Duration
	}
	videos := []demoVideo{
		{"user", "สำรวจแนวสายไฟช่วงเช้า.mp4", "queued", 42 * 1024 * 1024, 10 * time.Minute, 0},
		{"user", "ตรวจเส้นทางชุมชน.mp4", "processed", 78 * 1024 * 1024, 27 * time.Hour, 25 * time.Hour},
		{"admin", "วิดีโอรอตรวจจากภาคสนาม.mp4", "queued", 56 * 1024 * 1024, 5 * time.Minute, 0},
		{"admin", "สำรวจจุดเสี่ยงเขตเมือง.mp4", "processed", 91 * 1024 * 1024, 3 * time.Hour, 2 * time.Hour},
		{"admin", "วิดีโอไฟล์เสีย.mp4", "failed", 18 * 1024 * 1024, 26 * time.Hour, 24 * time.Hour},
		{"superadmin", "วิดีโอภาพรวมระบบ.mp4", "processed", 125 * 1024 * 1024, 4 * time.Hour, 3 * time.Hour},
		{"superadmin", "วิดีโอทดสอบการอัปโหลด.mp4", "queued", 33 * 1024 * 1024, 23 * time.Hour, 0},
	}

	now := time.Now().UTC()
	for index, video := range videos {
		username := "demo_" + video.role
		var userID string
		err := tx.QueryRowContext(ctx, `
			SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id
			WHERE u.username = $1 AND r.name = $2 AND u.is_active
		`, username, video.role).Scan(&userID)
		if err == sql.ErrNoRows {
			return fmt.Errorf("%s is missing; run -seed-demo-users first", username)
		}
		if err != nil {
			return fmt.Errorf("find %s: %w", username, err)
		}

		var processedAt *time.Time
		if video.processedAgo > 0 {
			at := now.Add(-video.processedAgo)
			processedAt = &at
		}
		key := fmt.Sprintf("demo-notification-%s-%d-%d.mp4", video.role, now.UnixNano(), index)
		_, err = tx.ExecContext(ctx, `
			INSERT INTO video_uploads
				(uploaded_by, original_name, storage_key, size_bytes, status, created_at, processed_at)
			VALUES ($1, $2, $3, $4, $5, $6, $7)
		`, userID, video.name, key, video.sizeBytes, video.status, now.Add(-video.createdAgo), processedAt)
		if err != nil {
			return fmt.Errorf("seed notification video for %s: %w", username, err)
		}
	}

	return tx.Commit()
}
