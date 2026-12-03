package services

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"ai-dashcam-patrol/backend/internal/entities/detectionreview"
)

var (
	ErrReviewListQuery         = errors.New("cannot query pending reviews")
	ErrReviewListScan          = errors.New("cannot scan pending reviews")
	ErrReviewDetectionNotFound = errors.New("detection not found")
	ErrReviewAlreadyDecided    = errors.New("detection already reviewed")
	ErrReviewMissingCoords     = errors.New("detection missing coordinates")
	ErrReviewCreateRiskCase    = errors.New("cannot create risk case")
)

// ReviewService จัดการ query และ transaction สำหรับการตรวจสอบผลตรวจจับ
type ReviewService struct {
	db *sql.DB
}

// NewReviewService สร้าง ReviewService ใหม่
func NewReviewService(db *sql.DB) *ReviewService {
	return &ReviewService{db: db}
}

// ListPending ดึงรายการ detection ที่ยังไม่มีผลตรวจของแอดมิน
func (s *ReviewService) ListPending(ctx context.Context) ([]detectionreview.PendingReviewItem, error) {
	rows, err := s.db.QueryContext(ctx, `
		SELECT d.id, d.video_id, v.original_name, d.frame_offset_ms, d.risk_level,
		       d.confidence, d.camera_latitude, d.camera_longitude, d.captured_at,
		       d.frame_storage_key, d.created_at
		FROM detections d JOIN video_uploads v ON v.id = d.video_id
		WHERE NOT EXISTS (SELECT 1 FROM detection_reviews r WHERE r.detection_id = d.id AND r.decision IS NOT NULL)
		ORDER BY d.created_at DESC, d.id DESC`)
	if err != nil {
		return nil, fmt.Errorf("%w: %w", ErrReviewListQuery, err)
	}
	defer rows.Close()

	items := make([]detectionreview.PendingReviewItem, 0)
	for rows.Next() {
		var id, offset int64
		var videoID, videoName, level string
		var confidence, latitude, longitude sql.NullFloat64
		var capturedAt, frameKey sql.NullString
		var createdAt string
		if err := rows.Scan(&id, &videoID, &videoName, &offset, &level, &confidence, &latitude, &longitude, &capturedAt, &frameKey, &createdAt); err != nil {
			return nil, fmt.Errorf("%w: %w", ErrReviewListScan, err)
		}
		item := detectionreview.PendingReviewItem{
			ID:            id,
			VideoID:       videoID,
			VideoName:     videoName,
			FrameOffsetMs: offset,
			RiskLevel:     level,
			CreatedAt:     createdAt,
			HasFrame:      frameKey.Valid,
		}
		if confidence.Valid {
			val := confidence.Float64
			item.Confidence = &val
		}
		if latitude.Valid {
			lat := latitude.Float64
			lng := longitude.Float64
			item.Latitude = &lat
			item.Longitude = &lng
		}
		if capturedAt.Valid {
			val := capturedAt.String
			item.CapturedAt = &val
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("%w: %w", ErrReviewListScan, err)
	}
	return items, nil
}

// GetFrameStorageKey ดึง path ของไฟล์ภาพเฟรมจากฐานข้อมูล
func (s *ReviewService) GetFrameStorageKey(ctx context.Context, detectionID int64) (string, error) {
	var key string
	err := s.db.QueryRowContext(ctx, `SELECT frame_storage_key FROM detections WHERE id = $1`, detectionID).Scan(&key)
	if err != nil {
		return "", err
	}
	return key, nil
}

// Decide บันทึกผลการตรวจสอบและสร้าง risk_case เมื่อยืนยันจุดเสี่ยง
func (s *ReviewService) Decide(ctx context.Context, detectionID int64, reviewerID, decision, note string) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	var level string
	var latitude, longitude sql.NullFloat64
	err = tx.QueryRowContext(ctx, `SELECT risk_level, camera_latitude, camera_longitude FROM detections WHERE id = $1 FOR UPDATE`, detectionID).Scan(&level, &latitude, &longitude)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrReviewDetectionNotFound
	}
	if err != nil {
		return err
	}

	var reviewed bool
	if err = tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM detection_reviews WHERE detection_id = $1 AND decision IS NOT NULL)`, detectionID).Scan(&reviewed); err != nil {
		return err
	}
	if reviewed {
		return ErrReviewAlreadyDecided
	}

	if decision == "confirmed" {
		if !latitude.Valid || !longitude.Valid {
			return ErrReviewMissingCoords
		}
		var caseID int64
		err = tx.QueryRowContext(ctx, `INSERT INTO risk_cases (case_code, latitude, longitude, risk_level)
			VALUES ($1, $2, $3, $4) RETURNING id`, fmt.Sprintf("RISK-%d", detectionID), latitude.Float64, longitude.Float64, level).Scan(&caseID)
		if err == nil {
			_, err = tx.ExecContext(ctx, `UPDATE detections SET risk_case_id = $1 WHERE id = $2`, caseID, detectionID)
		}
		if err != nil {
			return fmt.Errorf("%w: %w", ErrReviewCreateRiskCase, err)
		}
	}

	if _, err = tx.ExecContext(ctx, `INSERT INTO detection_reviews (detection_id, reviewed_by, decision, note, reviewed_at)
		VALUES ($1, $2, $3, $4, NOW())`, detectionID, reviewerID, decision, note); err != nil {
		return err
	}
	return tx.Commit()
}
