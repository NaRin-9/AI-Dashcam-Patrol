package controllers

import (
	"bytes"
	"context"
	"database/sql"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"ai-dashcam-patrol/backend/internal/entities/livemap"
	"ai-dashcam-patrol/backend/internal/services"
)

type LiveMapController struct {
	db       *sql.DB
	photoDir string
	hub      *services.NotificationHub
}

func NewLiveMapController(db *sql.DB, photoDir string, hub *services.NotificationHub) *LiveMapController {
	return &LiveMapController{db: db, photoDir: photoDir, hub: hub}
}

func (ctrl *LiveMapController) confirmedCases(ctx context.Context) ([]livemap.RiskCaseMarker, error) {
	rows, err := ctrl.db.QueryContext(ctx, `
		SELECT rc.case_code, rc.longitude, rc.latitude, rc.risk_level, rc.pole_code, rc.status,
		       COALESCE(rc.coordinate_source,''),
		       EXISTS (SELECT 1 FROM detections d JOIN detection_reviews r ON r.detection_id=d.id
		               WHERE d.risk_case_id=rc.id AND r.decision='confirmed' AND d.frame_storage_key <> ''),
		       rc.resolution_note, u.username, rc.status_updated_at, rc.resolved_at,
		       rc.resolution_image_key IS NOT NULL,
		       rc.review_status, rc.review_note, reviewer.username, rc.reviewed_at,
		       COALESCE((SELECT d.captured_at FROM detections d WHERE d.risk_case_id = rc.id
		                 ORDER BY d.id LIMIT 1), rc.created_at)
		FROM risk_cases rc
		LEFT JOIN users u ON u.id = rc.status_updated_by
		LEFT JOIN users reviewer ON reviewer.id = rc.reviewed_by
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
		var note, updatedBy, reviewStatus, reviewNote, reviewedBy sql.NullString
		var updatedAt, resolvedAt, reviewedAt sql.NullTime
		if err := rows.Scan(&item.ID, &item.ConfirmedLocation[0], &item.ConfirmedLocation[1], &item.RiskLevel, &pole, &item.Status, &item.CoordinateSource, &item.HasFrame, &note, &updatedBy, &updatedAt, &resolvedAt, &item.HasResolutionPhoto, &reviewStatus, &reviewNote, &reviewedBy, &reviewedAt, &item.CapturedAt); err != nil {
			return nil, err
		}
		if pole.Valid {
			item.PoleID = &pole.String
		}
		if note.Valid {
			item.ResolutionNote = &note.String
		}
		if updatedBy.Valid {
			item.StatusUpdatedBy = &updatedBy.String
		}
		if updatedAt.Valid {
			value := updatedAt.Time.Format(time.RFC3339)
			item.StatusUpdatedAt = &value
		}
		if resolvedAt.Valid {
			value := resolvedAt.Time.Format(time.RFC3339)
			item.ResolvedAt = &value
		}
		if reviewStatus.Valid {
			item.ReviewStatus = &reviewStatus.String
		}
		if reviewNote.Valid {
			item.ReviewNote = &reviewNote.String
		}
		if reviewedBy.Valid {
			item.ReviewedBy = &reviewedBy.String
		}
		if reviewedAt.Valid {
			value := reviewedAt.Time.Format(time.RFC3339)
			item.ReviewedAt = &value
		}
		cases = append(cases, item)
	}
	return cases, rows.Err()
}

// UpdateRiskCaseStatus allows field users to move a confirmed case forward one step.
func (ctrl *LiveMapController) UpdateRiskCaseStatus(c *gin.Context) {
	code := strings.TrimSpace(c.Param("id"))
	if code == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "รหัสเคสไม่ถูกต้อง"})
		return
	}
	var request struct {
		Status string `json:"status"`
		Note   string `json:"note"`
	}
	var photoKey string
	if strings.HasPrefix(c.GetHeader("Content-Type"), "multipart/form-data") {
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 6<<20)
		if err := c.Request.ParseMultipartForm(6 << 20); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "ไฟล์ภาพใหญ่เกินไปหรือข้อมูลไม่ถูกต้อง"})
			return
		}
		defer c.Request.MultipartForm.RemoveAll()
		request.Status = c.PostForm("status")
		request.Note = c.PostForm("note")
	} else if c.ShouldBindJSON(&request) != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "ข้อมูลสถานะไม่ถูกต้อง"})
		return
	}
	request.Note = strings.TrimSpace(request.Note)
	previous := ""
	switch request.Status {
	case "in_progress":
		previous = "open"
	case "resolved":
		previous = "in_progress"
		if c.Request.MultipartForm == nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "กรุณาแนบภาพหลังดำเนินงาน"})
			return
		}
	default:
		c.JSON(http.StatusBadRequest, gin.H{"error": "สถานะงานไม่ถูกต้อง"})
		return
	}
	if len([]rune(request.Note)) > 2000 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "หมายเหตุต้องไม่เกิน 2000 ตัวอักษร"})
		return
	}
	var previousPhotoKey string
	if request.Status == "resolved" {
		files := c.Request.MultipartForm.File["photo"]
		if len(files) != 1 || files[0].Size == 0 || files[0].Size > 5<<20 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "กรุณาแนบภาพ JPEG หรือ PNG ขนาดไม่เกิน 5 MB"})
			return
		}
		file, err := files[0].Open()
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "อ่านภาพไม่สำเร็จ"})
			return
		}
		content, readErr := io.ReadAll(io.LimitReader(file, (5<<20)+1))
		file.Close()
		if readErr != nil || len(content) > 5<<20 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "อ่านภาพไม่สำเร็จหรือไฟล์ใหญ่เกินไป"})
			return
		}
		_, format, err := image.DecodeConfig(bytes.NewReader(content))
		if err != nil || (format != "jpeg" && format != "png") {
			c.JSON(http.StatusUnsupportedMediaType, gin.H{"error": "รองรับเฉพาะภาพ JPEG หรือ PNG"})
			return
		}
		ext := ".jpg"
		if format == "png" {
			ext = ".png"
		}
		if err := os.MkdirAll(ctrl.photoDir, 0700); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "เตรียมพื้นที่เก็บภาพไม่สำเร็จ"})
			return
		}
		saved, err := os.CreateTemp(ctrl.photoDir, "case-*"+ext)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "บันทึกภาพไม่สำเร็จ"})
			return
		}
		photoKey = filepath.Base(saved.Name())
		_, writeErr := saved.Write(content)
		closeErr := saved.Close()
		if writeErr != nil || closeErr != nil {
			os.Remove(saved.Name())
			c.JSON(http.StatusInternalServerError, gin.H{"error": "บันทึกภาพไม่สำเร็จ"})
			return
		}
		defer func() {
			if photoKey != "" {
				os.Remove(filepath.Join(ctrl.photoDir, photoKey))
			}
		}()
		if err := ctrl.db.QueryRowContext(c.Request.Context(), `SELECT COALESCE(resolution_image_key, '') FROM risk_cases WHERE case_code = $1`, code).Scan(&previousPhotoKey); err != nil && err != sql.ErrNoRows {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "ตรวจสอบเคสไม่สำเร็จ"})
			return
		}
	}
	result, err := ctrl.db.ExecContext(c.Request.Context(), `
		UPDATE risk_cases SET status = $1, resolution_note = CASE WHEN $1 = 'resolved' THEN $2 ELSE resolution_note END,
		status_updated_by = $3, status_updated_at = NOW(),
		resolved_at = CASE WHEN $1 = 'resolved' THEN NOW() ELSE resolved_at END,
		resolution_image_key = CASE WHEN $1 = 'resolved' THEN $6 ELSE resolution_image_key END,
		review_status = CASE WHEN $1 = 'resolved' THEN 'pending' ELSE review_status END,
		review_note = CASE WHEN $1 = 'resolved' THEN NULL ELSE review_note END,
		reviewed_by = CASE WHEN $1 = 'resolved' THEN NULL ELSE reviewed_by END,
		reviewed_at = CASE WHEN $1 = 'resolved' THEN NULL ELSE reviewed_at END
		WHERE case_code = $4 AND status = $5
		AND EXISTS (SELECT 1 FROM detections d JOIN detection_reviews r ON r.detection_id = d.id
		            WHERE d.risk_case_id = risk_cases.id AND r.decision = 'confirmed')`,
		request.Status, request.Note, c.GetString("userId"), code, previous, photoKey)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "บันทึกสถานะงานไม่สำเร็จ"})
		return
	}
	changed, err := result.RowsAffected()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "ตรวจสอบผลการบันทึกไม่สำเร็จ"})
		return
	}
	if changed == 0 {
		var exists bool
		if err := ctrl.db.QueryRowContext(c.Request.Context(), `SELECT EXISTS (SELECT 1 FROM risk_cases WHERE case_code = $1)`, code).Scan(&exists); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "ตรวจสอบเคสไม่สำเร็จ"})
		} else if !exists {
			c.JSON(http.StatusNotFound, gin.H{"error": "ไม่พบเคส"})
		} else {
			c.JSON(http.StatusConflict, gin.H{"error": "สถานะเคสเปลี่ยนไปแล้ว กรุณาโหลดข้อมูลใหม่"})
		}
		return
	}
	photoKey = ""
	if previousPhotoKey != "" && previousPhotoKey == filepath.Base(previousPhotoKey) && !strings.Contains(previousPhotoKey, "\\") {
		_ = os.Remove(filepath.Join(ctrl.photoDir, previousPhotoKey))
	}
	if request.Status == "resolved" {
		ctrl.notifyActiveAdmins(c, code)
		if ctrl.hub != nil {
			id := "case:" + code + ":pending"
			ctrl.hub.Publish(c.GetString("userId"), services.NotificationEvent{ID: id, Type: "notification", Data: gin.H{"id": id}})
		}
	}
	c.JSON(http.StatusOK, gin.H{"status": request.Status})
}

func (ctrl *LiveMapController) notifyActiveAdmins(c *gin.Context, code string) {
	if ctrl.hub == nil {
		return
	}
	rows, err := ctrl.db.QueryContext(c.Request.Context(), `SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id WHERE r.name = 'admin' AND u.is_active`)
	if err != nil {
		return
	}
	defer rows.Close()
	event := services.NotificationEvent{ID: "case:" + code + ":pending", Type: "notification", Data: gin.H{"id": "case:" + code + ":pending"}}
	for rows.Next() {
		var userID string
		if rows.Scan(&userID) == nil {
			ctrl.hub.Publish(userID, event)
		}
	}
}

func (ctrl *LiveMapController) ReviewRiskCase(c *gin.Context) {
	var request struct {
		Decision string `json:"decision"`
		Note     string `json:"note"`
	}
	if c.ShouldBindJSON(&request) != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "ข้อมูลตรวจรับไม่ถูกต้อง"})
		return
	}
	request.Note = strings.TrimSpace(request.Note)
	if (request.Decision != "approved" && request.Decision != "rework") || (request.Decision == "rework" && request.Note == "") || len([]rune(request.Note)) > 2000 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "กรุณาระบุผลตรวจรับและเหตุผลเมื่อส่งกลับแก้ไข"})
		return
	}
	result, err := ctrl.db.ExecContext(c.Request.Context(), `
		UPDATE risk_cases SET review_status = $1, review_note = NULLIF($2, ''),
		reviewed_by = $3, reviewed_at = NOW(),
		status = CASE WHEN $1 = 'rework' THEN 'in_progress' ELSE status END,
		resolved_at = CASE WHEN $1 = 'rework' THEN NULL ELSE resolved_at END
		WHERE case_code = $4 AND status = 'resolved' AND review_status = 'pending'
		AND EXISTS (SELECT 1 FROM detections d JOIN detection_reviews r ON r.detection_id = d.id
		            WHERE d.risk_case_id = risk_cases.id AND r.decision = 'confirmed')`,
		request.Decision, request.Note, c.GetString("userId"), c.Param("id"))
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "บันทึกผลตรวจรับไม่สำเร็จ"})
		return
	}
	changed, err := result.RowsAffected()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "ตรวจสอบผลการบันทึกไม่สำเร็จ"})
		return
	}
	if changed == 0 {
		var exists bool
		if err := ctrl.db.QueryRowContext(c.Request.Context(), `SELECT EXISTS (SELECT 1 FROM risk_cases WHERE case_code = $1)`, c.Param("id")).Scan(&exists); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "ตรวจสอบเคสไม่สำเร็จ"})
		} else if !exists {
			c.JSON(http.StatusNotFound, gin.H{"error": "ไม่พบเคส"})
		} else {
			c.JSON(http.StatusConflict, gin.H{"error": "งานนี้ถูกตรวจรับไปแล้ว กรุณาโหลดข้อมูลใหม่"})
		}
		return
	}
	if ctrl.hub != nil {
		var submitterID string
		if ctrl.db.QueryRowContext(c.Request.Context(), `SELECT status_updated_by FROM risk_cases WHERE case_code = $1`, c.Param("id")).Scan(&submitterID) == nil {
			id := "case:" + c.Param("id") + ":" + request.Decision
			ctrl.hub.Publish(submitterID, services.NotificationEvent{ID: id, Type: "notification", Data: gin.H{"id": id}})
		}
	}
	c.JSON(http.StatusOK, gin.H{"reviewStatus": request.Decision})
}

func (ctrl *LiveMapController) GetResolutionPhoto(c *gin.Context) {
	var key string
	err := ctrl.db.QueryRowContext(c.Request.Context(), `
		SELECT rc.resolution_image_key FROM risk_cases rc
		WHERE rc.case_code = $1 AND rc.resolution_image_key IS NOT NULL
		AND EXISTS (SELECT 1 FROM detections d JOIN detection_reviews r ON r.detection_id = d.id
		            WHERE d.risk_case_id = rc.id AND r.decision = 'confirmed')`, c.Param("id")).Scan(&key)
	if err != nil || key != filepath.Base(key) || strings.Contains(key, "\\") {
		c.JSON(http.StatusNotFound, gin.H{"error": "ไม่พบภาพหลังดำเนินงาน"})
		return
	}
	root, err := os.OpenRoot(ctrl.photoDir)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "ไม่พบภาพหลังดำเนินงาน"})
		return
	}
	defer root.Close()
	file, err := root.Open(key)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "ไม่พบภาพหลังดำเนินงาน"})
		return
	}
	defer file.Close()
	contentType := "image/jpeg"
	if filepath.Ext(key) == ".png" {
		contentType = "image/png"
	} else if filepath.Ext(key) != ".jpg" {
		c.JSON(http.StatusNotFound, gin.H{"error": "รูปแบบภาพไม่รองรับ"})
		return
	}
	c.Header("Cache-Control", "no-store")
	c.DataFromReader(http.StatusOK, -1, contentType, file, nil)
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
