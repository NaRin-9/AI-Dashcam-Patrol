package services

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"ai-dashcam-patrol/backend/internal/entities/detectionreview"
)

var (
	ErrReviewInvalidCoords     = errors.New("invalid coordinates")
	ErrReviewInvalidLevel      = errors.New("invalid risk level")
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
		       d.frame_storage_key, d.created_at, COALESCE(d.side,''), d.end_offset_ms,
		       COALESCE((SELECT json_agg(json_build_object('id', e.id, 'tag', e.tag, 'offsetMs', e.frame_offset_ms) ORDER BY e.frame_offset_ms,e.id)
		                 FROM detection_evidence e WHERE e.detection_id=d.id),'[]')
		FROM detections d JOIN video_uploads v ON v.id = d.video_id
		WHERE v.deleted_at IS NULL
		  AND NOT EXISTS (SELECT 1 FROM detection_reviews r WHERE r.detection_id = d.id AND r.decision IS NOT NULL)
		ORDER BY d.created_at DESC, d.id DESC`)
	if err != nil {
		return nil, fmt.Errorf("%w: %w", ErrReviewListQuery, err)
	}
	defer rows.Close()

	items := make([]detectionreview.PendingReviewItem, 0)
	for rows.Next() {
		var item detectionreview.PendingReviewItem
		var frameKey sql.NullString
		if err := rows.Scan(&item.ID, &item.VideoID, &item.VideoName, &item.FrameOffsetMs, &item.RiskLevel,
			&item.Confidence, &item.Latitude, &item.Longitude, &item.CapturedAt, &frameKey,
			&item.CreatedAt, &item.Side, &item.EndOffsetMs, &item.Evidence); err != nil {
			return nil, fmt.Errorf("%w: %w", ErrReviewListScan, err)
		}
		item.HasFrame = frameKey.Valid && frameKey.String != ""
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("%w: %w", ErrReviewListScan, err)
	}
	return items, nil
}

// GetFrameStorageKey ดึง path ของไฟล์ภาพเฟรมจากฐานข้อมูล
func (s *ReviewService) GetFrameStorageKey(ctx context.Context, detectionID int64, evidenceID string) (string, error) {
	var key string
	err := s.db.QueryRowContext(ctx, `
		SELECT CASE WHEN $2 = '' THEN d.frame_storage_key ELSE e.frame_storage_key END
		FROM detections d JOIN video_uploads v ON v.id = d.video_id
		LEFT JOIN detection_evidence e ON e.detection_id = d.id AND e.id = NULLIF($2, '')::bigint
		WHERE d.id = $1 AND v.deleted_at IS NULL AND ($2 = '' OR e.id IS NOT NULL)`,
		detectionID, evidenceID).Scan(&key)
	return key, err
}

type ReviewDecision struct {
	Decision  string   `json:"decision"`
	Note      string   `json:"note"`
	Latitude  *float64 `json:"latitude"`
	Longitude *float64 `json:"longitude"`
	RiskLevel string   `json:"riskLevel"`
}

// Decide บันทึกผลการตรวจสอบและสร้าง risk_case เมื่อยืนยันจุดเสี่ยง
func (s *ReviewService) Decide(ctx context.Context, detectionID int64, reviewerID string, request ReviewDecision) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	var level string
	var latitude, longitude sql.NullFloat64
	err = tx.QueryRowContext(ctx, `SELECT d.risk_level, d.camera_latitude, d.camera_longitude
		FROM detections d JOIN video_uploads v ON v.id = d.video_id
		WHERE d.id = $1 AND v.deleted_at IS NULL FOR UPDATE OF d FOR SHARE OF v`, detectionID).Scan(&level, &latitude, &longitude)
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

	if request.Decision == "confirmed" {
		source := "camera_estimate"
		if request.Latitude != nil || request.Longitude != nil {
			if request.Latitude == nil || request.Longitude == nil || *request.Latitude < -90 || *request.Latitude > 90 || *request.Longitude < -180 || *request.Longitude > 180 {
				return ErrReviewInvalidCoords
			}
			if !latitude.Valid || !longitude.Valid || latitude.Float64 != *request.Latitude || longitude.Float64 != *request.Longitude {
				source = "reviewer"
			}
			latitude = sql.NullFloat64{Float64: *request.Latitude, Valid: true}
			longitude = sql.NullFloat64{Float64: *request.Longitude, Valid: true}
		}
		if request.RiskLevel != "" {
			level = request.RiskLevel
		}
		if level != "near" && level != "touching" {
			return ErrReviewInvalidLevel
		}

		if !latitude.Valid || !longitude.Valid {
			return ErrReviewMissingCoords
		}
		var caseID int64
		err = tx.QueryRowContext(ctx, `INSERT INTO risk_cases (case_code, latitude, longitude, risk_level,coordinate_source)
			VALUES ($1, $2, $3, $4,$5) RETURNING id`, fmt.Sprintf("RISK-%d", detectionID), latitude.Float64, longitude.Float64, level, source).Scan(&caseID)
		if err == nil {
			_, err = tx.ExecContext(ctx, `UPDATE detections SET risk_case_id = $1 WHERE id = $2`, caseID, detectionID)
		}
		if err != nil {
			return fmt.Errorf("%w: %w", ErrReviewCreateRiskCase, err)
		}
	}

	if _, err = tx.ExecContext(ctx, `INSERT INTO detection_reviews (detection_id, reviewed_by, decision, note, reviewed_at)
		VALUES ($1, $2, $3, $4, NOW())`, detectionID, reviewerID, request.Decision, request.Note); err != nil {
		return err
	}
	return tx.Commit()
}
