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
	reviewService *services.ReviewService
	db            *sql.DB
	frameDir      string
	hub           *services.NotificationHub
}

func NewReviewsController(reviewService *services.ReviewService, db *sql.DB, frameDir string, hub *services.NotificationHub) *ReviewsController {
	return &ReviewsController{reviewService: reviewService, db: db, frameDir: frameDir, hub: hub}
}

func (ctrl *ReviewsController) ListPending(c *gin.Context) {
	items, err := ctrl.reviewService.ListPending(c.Request.Context())
	if err != nil {
		if errors.Is(err, services.ErrReviewListScan) {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "อ่านรายการรอตรวจไม่สำเร็จ"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "โหลดรายการรอตรวจไม่สำเร็จ"})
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
	key, err := ctrl.reviewService.GetFrameStorageKey(c.Request.Context(), id, c.Query("evidence"))
	ctrl.serveFrame(c, key, err)
}

func (ctrl *ReviewsController) ConfirmedCaseFrame(c *gin.Context) {
	var key string
	err := ctrl.db.QueryRowContext(c.Request.Context(), `
		SELECT d.frame_storage_key FROM risk_cases rc
		JOIN detections d ON d.risk_case_id=rc.id
		JOIN detection_reviews r ON r.detection_id=d.id
		WHERE rc.case_code=$1 AND r.decision='confirmed' AND d.frame_storage_key <> ''
		ORDER BY d.id LIMIT 1`, c.Param("id")).Scan(&key)
	ctrl.serveFrame(c, key, err)
}

func (ctrl *ReviewsController) serveFrame(c *gin.Context, key string, err error) {
	if err != nil || !strings.HasPrefix(key, "frames/") || path.Clean(key) != key || strings.Contains(key, "\\") {
		c.JSON(http.StatusNotFound, gin.H{"error": "ไม่พบภาพเฟรม"})
		return
	}
	serveImageFile(c, ctrl.frameDir, key, "ไม่พบภาพเฟรม")
}

func serveImageFile(c *gin.Context, dir, key, notFoundMsg string) {
	root, err := os.OpenRoot(dir)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": notFoundMsg})
		return
	}
	defer root.Close()
	file, err := root.Open(key)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": notFoundMsg})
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
	var request services.ReviewDecision
	if c.ShouldBindJSON(&request) != nil || (request.Decision != "confirmed" && request.Decision != "rejected") {
		c.JSON(http.StatusBadRequest, gin.H{"error": "ผลตรวจไม่ถูกต้อง"})
		return
	}
	user := middleware.GetCurrentUser(c)
	err = ctrl.reviewService.Decide(c.Request.Context(), id, user.ID, request)
	if err != nil {
		switch {
		case errors.Is(err, services.ErrReviewDetectionNotFound):
			c.JSON(http.StatusNotFound, gin.H{"error": "ไม่พบเฟรม"})
		case errors.Is(err, services.ErrReviewAlreadyDecided):
			c.JSON(http.StatusConflict, gin.H{"error": "เฟรมนี้มีผลตรวจแล้ว"})
		case errors.Is(err, services.ErrReviewInvalidCoords):
			c.JSON(422, gin.H{"error": "พิกัดไม่ถูกต้อง"})
		case errors.Is(err, services.ErrReviewInvalidLevel):
			c.JSON(422, gin.H{"error": "กรุณาเลือกระดับความเสี่ยง"})
		case errors.Is(err, services.ErrReviewMissingCoords):
			c.JSON(http.StatusUnprocessableEntity, gin.H{"error": "ต้องมีพิกัดก่อนยืนยันจุดเสี่ยง"})
		case errors.Is(err, services.ErrReviewCreateRiskCase):
			c.JSON(http.StatusInternalServerError, gin.H{"error": "สร้างจุดเสี่ยงไม่สำเร็จ"})
		default:
			c.JSON(http.StatusInternalServerError, gin.H{"error": "บันทึกผลตรวจไม่สำเร็จ"})
		}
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
