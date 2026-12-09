package controllers

import (
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
)

// AIStatus links the last reported stage to the session currently owning the worker's queue lock.
func (ctrl *VideoUploadsController) AIStatus(c *gin.Context) {
	var result struct {
		Stage     string     `json:"stage"`
		Device    *string    `json:"device"`
		VideoID   *string    `json:"videoId"`
		VideoName *string    `json:"videoName"`
		StartedAt *time.Time `json:"startedAt"`
		Queued    int        `json:"queued"`
	}
	err := ctrl.db.QueryRowContext(c.Request.Context(), `
		SELECT CASE WHEN owner.pid IS NULL THEN 'offline' ELSE COALESCE(s.stage, 'unknown') END,
		       s.device, v.id, v.original_name, v.processing_started_at, q.queued
		FROM (SELECT count(*) AS queued FROM video_uploads WHERE status='queued' AND deleted_at IS NULL) q
		LEFT JOIN pg_locks owner ON owner.locktype='advisory' AND owner.granted
		     AND owner.database=(SELECT oid FROM pg_database WHERE datname=current_database())
		     AND owner.classid=0 AND owner.objid=72894301 AND owner.objsubid=1
		LEFT JOIN ai_worker_status s ON s.singleton AND s.session_pid=owner.pid
		LEFT JOIN video_uploads v ON v.id=s.video_id AND v.deleted_at IS NULL`).Scan(
		&result.Stage, &result.Device, &result.VideoID, &result.VideoName, &result.StartedAt, &result.Queued)
	if err != nil {
		_ = c.Error(err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "โหลดสถานะ AI ไม่สำเร็จ"})
		return
	}
	c.Header("Cache-Control", "no-store")
	c.JSON(http.StatusOK, result)
}
