package controllers

import (
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"ai-dashcam-patrol/backend/internal/middleware"
	"ai-dashcam-patrol/backend/internal/services"
)

type ReviewsController struct {
	db       *sql.DB
	frameDir string
	hub      *services.NotificationHub
}

func NewReviewsController(db *sql.DB, frameDir string, hub *services.NotificationHub) *ReviewsController {
	return &ReviewsController{db: db, frameDir: frameDir, hub: hub}
}

func (ctrl *ReviewsController) ListPending(c *gin.Context) {
	rows, err := ctrl.db.QueryContext(c.Request.Context(), `
		SELECT d.id, d.video_id, v.original_name, d.frame_offset_ms, d.risk_level,
		       d.confidence, d.camera_latitude, d.camera_longitude, d.captured_at,
		       d.frame_storage_key, d.created_at
		FROM detections d JOIN video_uploads v ON v.id = d.video_id
		WHERE NOT EXISTS (SELECT 1 FROM detection_reviews r WHERE r.detection_id = d.id AND r.decision IS NOT NULL)
		ORDER BY d.created_at DESC, d.id DESC`)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "โหลดรายการรอตรวจไม่สำเร็จ"})
		return
	}
	defer rows.Close()
	items := make([]gin.H, 0)
	for rows.Next() {
		var id, offset int64
		var videoID, videoName, level string
		var confidence, latitude, longitude sql.NullFloat64
		var capturedAt, frameKey sql.NullString
		var createdAt string
		if err := rows.Scan(&id, &videoID, &videoName, &offset, &level, &confidence, &latitude, &longitude, &capturedAt, &frameKey, &createdAt); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "อ่านรายการรอตรวจไม่สำเร็จ"})
			return
		}
		item := gin.H{"id": id, "videoId": videoID, "videoName": videoName, "frameOffsetMs": offset,
			"riskLevel": level, "createdAt": createdAt, "hasFrame": frameKey.Valid}
		if confidence.Valid {
			item["confidence"] = confidence.Float64
		}
		if latitude.Valid {
			item["latitude"] = latitude.Float64
			item["longitude"] = longitude.Float64
		}
		if capturedAt.Valid {
			item["capturedAt"] = capturedAt.String
		}
		items = append(items, item)
	}
	if rows.Err() != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "อ่านรายการรอตรวจไม่สำเร็จ"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"items": items})
}

func (ctrl *ReviewsController) Frame(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "รหัสเฟรมไม่ถูกต้อง"})
		return
	}
	var key string
	err = ctrl.db.QueryRowContext(c.Request.Context(), `SELECT frame_storage_key FROM detections WHERE id = $1`, id).Scan(&key)
	if err != nil || !strings.HasPrefix(key, "frames/") || path.Clean(key) != key || strings.Contains(key, "\\") {
		c.JSON(http.StatusNotFound, gin.H{"error": "ไม่พบภาพเฟรม"})
		return
	}
	root, err := os.OpenRoot(ctrl.frameDir)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "ไม่พบภาพเฟรม"})
		return
	}
	defer root.Close()
	file, err := root.Open(key)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "ไม่พบภาพเฟรม"})
		return
	}
	defer file.Close()
	contentType := "image/jpeg"
	if strings.EqualFold(filepath.Ext(key), ".png") {
		contentType = "image/png"
	} else if !strings.EqualFold(filepath.Ext(key), ".jpg") && !strings.EqualFold(filepath.Ext(key), ".jpeg") {
		c.JSON(http.StatusNotFound, gin.H{"error": "รูปแบบภาพไม่รองรับ"})
		return
	}
	c.Header("Cache-Control", "no-store")
	c.DataFromReader(http.StatusOK, -1, contentType, file, nil)
}

func (ctrl *ReviewsController) Decide(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "รหัสเฟรมไม่ถูกต้อง"})
		return
	}
	var request struct {
		Decision string `json:"decision"`
		Note     string `json:"note"`
	}
	if c.ShouldBindJSON(&request) != nil || (request.Decision != "confirmed" && request.Decision != "rejected") {
		c.JSON(http.StatusBadRequest, gin.H{"error": "ผลตรวจไม่ถูกต้อง"})
		return
	}
	tx, err := ctrl.db.BeginTx(c.Request.Context(), nil)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "บันทึกผลตรวจไม่สำเร็จ"})
		return
	}
	defer tx.Rollback()
	var level string
	var latitude, longitude sql.NullFloat64
	err = tx.QueryRowContext(c.Request.Context(), `SELECT risk_level, camera_latitude, camera_longitude FROM detections WHERE id = $1 FOR UPDATE`, id).Scan(&level, &latitude, &longitude)
	if errors.Is(err, sql.ErrNoRows) {
		c.JSON(http.StatusNotFound, gin.H{"error": "ไม่พบเฟรม"})
		return
	}
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "บันทึกผลตรวจไม่สำเร็จ"})
		return
	}
	var reviewed bool
	if err = tx.QueryRowContext(c.Request.Context(), `SELECT EXISTS(SELECT 1 FROM detection_reviews WHERE detection_id = $1 AND decision IS NOT NULL)`, id).Scan(&reviewed); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "บันทึกผลตรวจไม่สำเร็จ"})
		return
	}
	if reviewed {
		c.JSON(http.StatusConflict, gin.H{"error": "เฟรมนี้มีผลตรวจแล้ว"})
		return
	}
	if request.Decision == "confirmed" {
		if !latitude.Valid || !longitude.Valid {
			c.JSON(http.StatusUnprocessableEntity, gin.H{"error": "ต้องมีพิกัดก่อนยืนยันจุดเสี่ยง"})
			return
		}
		var caseID int64
		err = tx.QueryRowContext(c.Request.Context(), `INSERT INTO risk_cases (case_code, latitude, longitude, risk_level)
			VALUES ($1, $2, $3, $4) RETURNING id`, fmt.Sprintf("RISK-%d", id), latitude.Float64, longitude.Float64, level).Scan(&caseID)
		if err == nil {
			_, err = tx.ExecContext(c.Request.Context(), `UPDATE detections SET risk_case_id = $1 WHERE id = $2`, caseID, id)
		}
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "สร้างจุดเสี่ยงไม่สำเร็จ"})
			return
		}
	}
	user := middleware.GetCurrentUser(c)
	_, err = tx.ExecContext(c.Request.Context(), `INSERT INTO detection_reviews (detection_id, reviewed_by, decision, note, reviewed_at)
		VALUES ($1, $2, $3, $4, NOW())`, id, user.ID, request.Decision, request.Note)
	if err != nil || tx.Commit() != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "บันทึกผลตรวจไม่สำเร็จ"})
		return
	}
	if request.Decision == "confirmed" && ctrl.hub != nil {
		rows, queryErr := ctrl.db.QueryContext(c.Request.Context(), `SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id WHERE r.name = 'user' AND u.is_active`)
		if queryErr == nil {
			event := services.NotificationEvent{ID: fmt.Sprintf("risk:%d:confirmed", id), Type: "notification", Data: gin.H{"id": fmt.Sprintf("risk:%d:confirmed", id)}}
			for rows.Next() {
				var userID string
				if rows.Scan(&userID) == nil {
					ctrl.hub.Publish(userID, event)
				}
			}
			rows.Close()
		}
	}
	c.JSON(http.StatusOK, gin.H{"id": id, "decision": request.Decision})
}
