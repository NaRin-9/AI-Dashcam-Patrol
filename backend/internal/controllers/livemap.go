package controllers

import (
	"context"
	"database/sql"
	"net/http"

	"github.com/gin-gonic/gin"

	"ai-dashcam-patrol/backend/internal/entities/livemap"
)

type LiveMapController struct{ db *sql.DB }

func NewLiveMapController(db *sql.DB) *LiveMapController { return &LiveMapController{db: db} }

func (ctrl *LiveMapController) confirmedCases(ctx context.Context) ([]livemap.RiskCaseMarker, error) {
	rows, err := ctrl.db.QueryContext(ctx, `
		SELECT rc.case_code, rc.longitude, rc.latitude, rc.risk_level, rc.pole_code, rc.status,
		       COALESCE((SELECT d.captured_at FROM detections d WHERE d.risk_case_id = rc.id
		                 ORDER BY d.id LIMIT 1), rc.created_at)
		FROM risk_cases rc
		WHERE EXISTS (SELECT 1 FROM detections d JOIN detection_reviews r ON r.detection_id = d.id
		              WHERE d.risk_case_id = rc.id AND r.decision = 'confirmed')
		ORDER BY rc.created_at DESC, rc.id DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	cases := make([]livemap.RiskCaseMarker, 0)
	for rows.Next() {
		var item livemap.RiskCaseMarker
		var pole sql.NullString
		if err := rows.Scan(&item.ID, &item.ConfirmedLocation[0], &item.ConfirmedLocation[1], &item.RiskLevel, &pole, &item.Status, &item.CapturedAt); err != nil {
			return nil, err
		}
		if pole.Valid {
			item.PoleID = &pole.String
		}
		cases = append(cases, item)
	}
	return cases, rows.Err()
}

func (ctrl *LiveMapController) GetRiskCases(c *gin.Context) {
	cases, err := ctrl.confirmedCases(c.Request.Context())
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "โหลดจุดเสี่ยงไม่สำเร็จ"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"cases": cases})
}

// GetLiveMap คืนเฉพาะจุดเสี่ยงที่ยืนยันแล้วสำหรับแผนที่
func (ctrl *LiveMapController) GetLiveMap(c *gin.Context) {
	cases, err := ctrl.confirmedCases(c.Request.Context())
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "โหลดจุดเสี่ยงไม่สำเร็จ"})
		return
	}
	liveMap := livemap.LiveMap{Tracks: []livemap.Track{}, Spans: []livemap.RiskSpan{}, Cases: cases}
	c.JSON(http.StatusOK, liveMap)
}
