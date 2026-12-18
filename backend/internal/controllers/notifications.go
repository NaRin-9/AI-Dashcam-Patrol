package controllers

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/lib/pq"

	"ai-dashcam-patrol/backend/internal/middleware"
	"ai-dashcam-patrol/backend/internal/services"
)

type NotificationsController struct {
	db  *sql.DB
	hub *services.NotificationHub
}

func NewNotificationsController(db *sql.DB, hub *services.NotificationHub) *NotificationsController {
	return &NotificationsController{db: db, hub: hub}
}

type notificationItem struct {
	ID        string    `json:"id"`
	Kind      string    `json:"kind"`
	Title     string    `json:"title"`
	Message   string    `json:"message"`
	Timestamp time.Time `json:"timestamp"`
	Path      string    `json:"path"`
}

// List uses the current role and ownership at request time, including after a role change.
func (ctrl *NotificationsController) List(c *gin.Context) {
	user := middleware.GetCurrentUser(c)
	items := make([]notificationItem, 0)
	if user.RoleName == "superadmin" {
		c.JSON(http.StatusOK, gin.H{"items": items})
		return
	}
	videoQuery := `SELECT v.id, v.original_name, v.status, v.created_at, COALESCE(v.failed_at, v.processed_at),
		v.processing_started_at,
		EXISTS (
			SELECT 1 FROM detections d WHERE d.video_id = v.id
			AND NOT EXISTS (SELECT 1 FROM detection_reviews r WHERE r.detection_id = d.id AND r.decision IS NOT NULL))
		FROM video_uploads v WHERE v.deleted_at IS NULL`
	args := []any{}
	if user.RoleName == "user" {
		videoQuery += ` AND v.uploaded_by = $1`
		args = append(args, user.ID)
	}
	videoQuery += ` ORDER BY v.created_at DESC LIMIT 100`
	rows, err := ctrl.db.QueryContext(c.Request.Context(), videoQuery, args...)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "โหลดการแจ้งเตือนไม่สำเร็จ"})
		return
	}
	for rows.Next() {
		var id, name, status string
		var created time.Time
		var processed, started sql.NullTime
		var pendingReview bool
		if err = rows.Scan(&id, &name, &status, &created, &processed, &started, &pendingReview); err != nil {
			break
		}
		path := "/my-videos?video=" + id
		uploadTitle := "อัปโหลดวิดีโอแล้ว"
		if user.RoleName == "admin" {
			uploadTitle = "มีวิดีโอใหม่เข้ามา"
		}
		items = append(items, notificationItem{"video:" + id + ":queued", "queued", uploadTitle, name, created, path})
		if started.Valid || status == "processing" {
			at := created
			if started.Valid {
				at = started.Time
			}
			items = append(items, notificationItem{"video:" + id + ":processing", "processing", "เริ่มประมวลผลวิดีโอ", name, at, path})
		}
		if status == "processed" || status == "failed" {
			at := created
			if processed.Valid {
				at = processed.Time
			}
			title := "ประมวลผลวิดีโอเสร็จแล้ว"
			if user.RoleName == "admin" && status == "processed" && pendingReview {
				title = "ประมวลผลเสร็จแล้ว · ตรวจสอบเฟรมที่ตรวจจับ"
				path = "/reviews"
			}
			if status == "failed" {
				title = "ประมวลผลวิดีโอไม่สำเร็จ"
			}
			items = append(items, notificationItem{"video:" + id + ":" + status, status, title, name, at, path})
		}
	}
	if err == nil {
		err = rows.Err()
	}
	rows.Close()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "โหลดการแจ้งเตือนไม่สำเร็จ"})
		return
	}
	if user.RoleName == "user" {
		rows, err = ctrl.db.QueryContext(c.Request.Context(), `SELECT r.detection_id, rc.case_code, rc.risk_level, v.original_name, r.reviewed_at
			FROM detection_reviews r JOIN detections d ON d.id = r.detection_id JOIN video_uploads v ON v.id = d.video_id
			JOIN risk_cases rc ON rc.id = d.risk_case_id
			WHERE r.decision = 'confirmed' ORDER BY r.reviewed_at DESC LIMIT 100`)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "โหลดการแจ้งเตือนไม่สำเร็จ"})
			return
		}
		for rows.Next() {
			var id int64
			var code, level, name string
			var at time.Time
			if err = rows.Scan(&id, &code, &level, &name, &at); err != nil {
				break
			}
			items = append(items, notificationItem{fmt.Sprintf("risk:%d:confirmed", id), "confirmed", "ยืนยันเฟรมเป็นจุดเสี่ยงแล้ว", name + " · ระดับความเสี่ยง " + level, at, "/risk-cases?case=" + code})
		}
		if err == nil {
			err = rows.Err()
		}
		rows.Close()
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "โหลดการแจ้งเตือนไม่สำเร็จ"})
			return
		}
	}
	if user.RoleName == "admin" || user.RoleName == "user" {
		query := `SELECT case_code, review_status, COALESCE(review_note, ''),
		                 status_updated_at, reviewed_at
		          FROM risk_cases WHERE review_status IS NOT NULL`
		args := []any{}
		if user.RoleName == "admin" {
			query += ` AND review_status = 'pending'`
		} else {
			query += ` AND status_updated_by = $1 AND review_status IN ('pending', 'approved', 'rework')`
			args = append(args, user.ID)
		}
		query += ` ORDER BY COALESCE(reviewed_at, status_updated_at, created_at) DESC LIMIT 100`
		rows, err = ctrl.db.QueryContext(c.Request.Context(), query, args...)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "โหลดการแจ้งเตือนไม่สำเร็จ"})
			return
		}
		for rows.Next() {
			var code, status, note string
			var submittedAt, reviewedAt sql.NullTime
			if err = rows.Scan(&code, &status, &note, &submittedAt, &reviewedAt); err != nil {
				break
			}
			at := time.Now()
			if submittedAt.Valid {
				at = submittedAt.Time
			}
			title := "มีงานรอตรวจรับ"
			message := "เคส " + code + " ส่งภาพหลังดำเนินงานแล้ว"
			path := "/case-reviews?case=" + code
			if user.RoleName == "user" {
				path = "/risk-cases?case=" + code
				if reviewedAt.Valid {
					at = reviewedAt.Time
				}
				if status == "pending" {
					title = "ส่งงานแล้ว รอตรวจรับ"
					message = "เคส " + code + " ส่งภาพหลังดำเนินงานแล้ว"
				} else if status == "approved" {
					title = "งานผ่านการตรวจรับแล้ว"
					message = "เคส " + code + " เสร็จสิ้น"
				} else {
					title = "งานถูกส่งกลับแก้ไข"
					message = "เคส " + code + " · " + note
				}
			}
			items = append(items, notificationItem{"case:" + code + ":" + status + ":" + at.Format(time.RFC3339Nano), status, title, message, at, path})
		}
		if err == nil {
			err = rows.Err()
		}
		rows.Close()
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "โหลดการแจ้งเตือนไม่สำเร็จ"})
			return
		}
	}
	c.Header("Cache-Control", "no-store")
	c.JSON(http.StatusOK, gin.H{"items": items})
}

// The Python worker writes to PostgreSQL directly. LISTEN receives committed changes only.
func (ctrl *NotificationsController) ListenVideoStatus(dsn string) (*pq.Listener, error) {
	listener := pq.NewListener(dsn, time.Second, 30*time.Second, nil)
	if err := listener.Listen("video_status"); err != nil {
		listener.Close()
		return nil, err
	}
	go func() {
		for event := range listener.Notify {
			if event == nil {
				continue
			}
			videoID, status, ok := strings.Cut(event.Extra, ":")
			if !ok {
				continue
			}
			if err := ctrl.publishVideoStatus(videoID, status); err != nil {
				log.Printf("video notification: %v", err)
			}
		}
	}()
	return listener, nil
}

func (ctrl *NotificationsController) publishVideoStatus(videoID, status string) error {
	rows, err := ctrl.db.Query(`SELECT u.id FROM users u JOIN roles r ON r.id=u.role_id
		JOIN video_uploads v ON v.id=$1
		WHERE u.is_active AND (r.name='admin' OR (r.name='user' AND u.id=v.uploaded_by))
		AND (v.deleted_at IS NULL OR $2='deleted')`, videoID, status)
	if err != nil {
		return err
	}
	defer rows.Close()
	id := "video:" + videoID + ":" + status
	for rows.Next() {
		var recipient string
		if err := rows.Scan(&recipient); err != nil {
			return err
		}
		ctrl.hub.Publish(recipient, services.NotificationEvent{ID: id, Type: "notification", Data: gin.H{"id": id}})
	}
	return rows.Err()
}

// Stream เปิด connection สำหรับรับการแจ้งเตือนใหม่แบบ Server-Sent Events
func (ctrl *NotificationsController) Stream(c *gin.Context) {
	user := middleware.GetCurrentUser(c)
	events, unsubscribe := ctrl.hub.Subscribe(user.ID)
	defer unsubscribe()

	c.Header("Content-Type", "text/event-stream")
	c.Header("Cache-Control", "no-cache")
	c.Header("Connection", "keep-alive")
	c.Header("X-Accel-Buffering", "no")

	flusher, ok := c.Writer.(http.Flusher)
	if !ok {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "streaming is not supported"})
		return
	}

	fmt.Fprint(c.Writer, ": connected\n\n")
	flusher.Flush()

	keepAlive := time.NewTicker(25 * time.Second)
	defer keepAlive.Stop()

	for {
		select {
		case <-c.Request.Context().Done():
			return
		case event, open := <-events:
			if !open {
				return
			}
			payload, err := json.Marshal(event.Data)
			if err != nil {
				continue
			}
			if event.ID != "" {
				fmt.Fprintf(c.Writer, "id: %s\n", event.ID)
			}
			if event.Type != "" {
				fmt.Fprintf(c.Writer, "event: %s\n", event.Type)
			}
			fmt.Fprintf(c.Writer, "data: %s\n\n", payload)
			flusher.Flush()
		case <-keepAlive.C:
			fmt.Fprint(c.Writer, ": ping\n\n")
			flusher.Flush()
		}
	}
}
