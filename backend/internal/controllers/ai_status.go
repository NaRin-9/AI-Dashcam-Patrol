package controllers

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
)

// AIStatus links the last reported stage to the session currently owning the worker's queue lock.
func (ctrl *VideoUploadsController) readAIStatus(ctx context.Context) ([]byte, error) {
	var result struct {
		Progress     json.RawMessage `json:"progress"`
		Completed    *string         `json:"completedVideo"`
		Stage        string          `json:"stage"`
		Device       *string         `json:"device"`
		VideoID      *string         `json:"videoId"`
		VideoName    *string         `json:"videoName"`
		StartedAt    *time.Time      `json:"startedAt"`
		Queued       int             `json:"queued"`
		HistoryTotal int             `json:"historyTotal"`
		LatestID     *string         `json:"latestHistoryId"`
	}
	err := ctrl.db.QueryRowContext(ctx, `
		SELECT CASE WHEN owner.pid IS NULL THEN 'offline' ELSE COALESCE(s.stage, 'unknown') END,
		       s.device, v.id, v.original_name, v.processing_started_at, q.queued, q.finished,
		       (SELECT id FROM video_uploads WHERE deleted_at IS NULL AND status IN ('processed','failed')
		        ORDER BY COALESCE(failed_at,processed_at,created_at) DESC,id DESC LIMIT 1),
		       COALESCE(CASE WHEN v.id IS NOT NULL THEN s.progress END, 'null'::jsonb),
		       (SELECT original_name FROM video_uploads WHERE deleted_at IS NULL AND status='processed'
		        AND processed_at IS NOT NULL ORDER BY processed_at DESC,id DESC LIMIT 1)
		FROM (SELECT count(*) FILTER (WHERE status='queued') AS queued,
		             count(*) FILTER (WHERE status IN ('processed','failed')) AS finished
		      FROM video_uploads WHERE deleted_at IS NULL) q
		LEFT JOIN pg_locks owner ON owner.locktype='advisory' AND owner.granted
		     AND owner.database=(SELECT oid FROM pg_database WHERE datname=current_database())
		     AND owner.classid=0 AND owner.objid=72894301 AND owner.objsubid=1
		LEFT JOIN ai_worker_status s ON s.singleton AND s.session_pid=owner.pid
		LEFT JOIN video_uploads v ON v.id=s.video_id AND v.deleted_at IS NULL`).Scan(
		&result.Stage, &result.Device, &result.VideoID, &result.VideoName, &result.StartedAt, &result.Queued,
		&result.HistoryTotal, &result.LatestID, &result.Progress, &result.Completed)
	if err != nil {
		return nil, err
	}
	return json.Marshal(result)
}

func (ctrl *VideoUploadsController) AIStatus(c *gin.Context) {
	result, err := ctrl.readAIStatus(c.Request.Context())
	if err != nil {
		_ = c.Error(err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "โหลดสถานะ AI ไม่สำเร็จ"})
		return
	}
	c.Header("Cache-Control", "no-store")
	c.Data(http.StatusOK, "application/json", result)
}

func (ctrl *VideoUploadsController) AIHistory(c *gin.Context) {
	const pageSize = 20
	page, err := strconv.ParseInt(c.DefaultQuery("page", "1"), 10, 32)
	if err != nil || page < 1 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "เลขหน้าไม่ถูกต้อง"})
		return
	}
	var total int
	var videos json.RawMessage
	err = ctrl.db.QueryRowContext(c.Request.Context(), `
		WITH history AS NOT MATERIALIZED (
			SELECT id, original_name AS name, status, created_at AS "createdAt",
			       processed_at AS "processedAt", failed_at AS "failedAt"
			FROM video_uploads WHERE deleted_at IS NULL AND status IN ('processed','failed')
		)
		SELECT (SELECT count(*) FROM history), COALESCE(json_agg(p),'[]')
		FROM (
			SELECT * FROM history ORDER BY COALESCE("failedAt","processedAt","createdAt") DESC, id DESC
			LIMIT $1 OFFSET $2
		) p`, pageSize, (page-1)*pageSize).Scan(&total, &videos)
	if err != nil {
		_ = c.Error(err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "โหลดประวัติไม่สำเร็จ"})
		return
	}
	c.Header("Cache-Control", "no-store")
	c.JSON(http.StatusOK, gin.H{"videos": videos, "total": total, "pageSize": pageSize})
}

type aiStatusCache struct {
	sync.Mutex
	payload []byte
	next    time.Time
}

// Share one snapshot across admin streams. No polling runs without a client.
func (ctrl *VideoUploadsController) streamSnapshot(ctx context.Context) ([]byte, time.Time, error) {
	cache := &ctrl.streamStatus
	cache.Lock()
	defer cache.Unlock()
	if ctx.Err() != nil {
		return nil, time.Time{}, ctx.Err()
	}
	if !time.Now().Before(cache.next) {
		payload, err := ctrl.readAIStatus(ctx)
		if err != nil {
			return nil, time.Time{}, err
		}
		cache.payload = payload
		cache.next = time.Now().Add(2 * time.Second)
	}
	return cache.payload, cache.next, nil
}

func (ctrl *VideoUploadsController) StreamAIStatus(c *gin.Context) {
	ctx := c.Request.Context()
	c.Header("Content-Type", "text/event-stream")
	c.Header("Cache-Control", "no-cache, no-store")
	c.Header("X-Accel-Buffering", "no")
	heartbeat := time.NewTicker(15 * time.Second)
	defer heartbeat.Stop()
	var previous string
	for {
		payload, next, err := ctrl.streamSnapshot(ctx)
		if err != nil {
			if ctx.Err() == nil {
				_ = c.Error(err)
			}
			return
		}
		if string(payload) != previous {
			if _, err := fmt.Fprintf(c.Writer, "event: status\ndata: %s\n\n", payload); err != nil {
				return
			}
			c.Writer.Flush()
			previous = string(payload)
		}
		select {
		case <-ctx.Done():
			return
		case <-heartbeat.C:
			if _, err := fmt.Fprint(c.Writer, ": keepalive\n\n"); err != nil {
				return
			}
			c.Writer.Flush()
		case <-time.After(time.Until(next)):
		}
	}
}
