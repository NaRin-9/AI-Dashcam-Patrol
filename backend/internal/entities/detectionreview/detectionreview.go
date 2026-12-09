package detectionreview

import (
	"encoding/json"
	"time"
)

// DetectionReview เก็บผลตรวจของแอดมินในตาราง detection_reviews
type DetectionReview struct {
	ID          int        `json:"id"`
	DetectionID int        `json:"detectionId"`
	ReviewedBy  *string    `json:"reviewedBy"` // users.id (UUID)
	Decision    *string    `json:"decision"`
	Note        *string    `json:"note"`
	ReviewedAt  *time.Time `json:"reviewedAt"`
}

// PendingReviewItem แทนรายการ detection ที่รอแอดมินตรวจสอบ
type PendingReviewItem struct {
	Side          string          `json:"side,omitempty"`
	EndOffsetMs   *int64          `json:"endOffsetMs,omitempty"`
	Evidence      json.RawMessage `json:"evidence"`
	ID            int64           `json:"id"`
	VideoID       string          `json:"videoId"`
	VideoName     string          `json:"videoName"`
	FrameOffsetMs int64           `json:"frameOffsetMs"`
	RiskLevel     string          `json:"riskLevel"`
	CreatedAt     string          `json:"createdAt"`
	HasFrame      bool            `json:"hasFrame"`
	Confidence    *float64        `json:"confidence,omitempty"`
	Latitude      *float64        `json:"latitude,omitempty"`
	Longitude     *float64        `json:"longitude,omitempty"`
	CapturedAt    *string         `json:"capturedAt,omitempty"`
}
