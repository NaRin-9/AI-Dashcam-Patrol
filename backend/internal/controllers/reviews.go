package controllers

import (
	"errors"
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
	frameDir      string
}

func NewReviewsController(reviewService *services.ReviewService, frameDir string) *ReviewsController {
	return &ReviewsController{reviewService: reviewService, frameDir: frameDir}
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
	key, err := ctrl.reviewService.GetFrameStorageKey(c.Request.Context(), id)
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
	user := middleware.GetCurrentUser(c)
	err = ctrl.reviewService.Decide(c.Request.Context(), id, user.ID, request.Decision, request.Note)
	if err != nil {
		switch {
		case errors.Is(err, services.ErrReviewDetectionNotFound):
			c.JSON(http.StatusNotFound, gin.H{"error": "ไม่พบเฟรม"})
		case errors.Is(err, services.ErrReviewAlreadyDecided):
			c.JSON(http.StatusConflict, gin.H{"error": "เฟรมนี้มีผลตรวจแล้ว"})
		case errors.Is(err, services.ErrReviewMissingCoords):
			c.JSON(http.StatusUnprocessableEntity, gin.H{"error": "ต้องมีพิกัดก่อนยืนยันจุดเสี่ยง"})
		case errors.Is(err, services.ErrReviewCreateRiskCase):
			c.JSON(http.StatusInternalServerError, gin.H{"error": "สร้างจุดเสี่ยงไม่สำเร็จ"})
		default:
			c.JSON(http.StatusInternalServerError, gin.H{"error": "บันทึกผลตรวจไม่สำเร็จ"})
		}
		return
	}
	c.JSON(http.StatusOK, gin.H{"id": id, "decision": request.Decision})
}
