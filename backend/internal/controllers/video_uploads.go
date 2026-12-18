package controllers

import (
	"bytes"
	"crypto/sha256"
	"database/sql"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"unicode/utf8"

	"ai-dashcam-patrol/backend/internal/entities/videoupload"
	"ai-dashcam-patrol/backend/internal/middleware"
	"ai-dashcam-patrol/backend/internal/services"
	"github.com/gin-gonic/gin"
)

type VideoUploadsController struct {
	streamStatus aiStatusCache
	db           *sql.DB
	dir          string
	playbackKey  []byte
	hub          *services.NotificationHub
}

const maxVideoBytes int64 = 1 << 30 // 1 GiB

func NewVideoUploadsController(db *sql.DB, dir, jwtSecret string, hub *services.NotificationHub) *VideoUploadsController {
	return &VideoUploadsController{db: db, dir: dir, playbackKey: []byte("video-playback:" + jwtSecret), hub: hub}
}

func (ctrl *VideoUploadsController) ListVisible(c *gin.Context) {
	user := middleware.GetCurrentUser(c)
	query := `SELECT v.id, v.original_name, v.size_bytes, v.status, v.created_at, v.processed_at, v.failed_at,
		COALESCE(v.uploaded_by::text, ''), COALESCE(u.username, '')
		FROM video_uploads v
		LEFT JOIN users u ON u.id = v.uploaded_by
		LEFT JOIN roles uploader_role ON uploader_role.id = u.role_id
		WHERE v.deleted_at IS NULL`
	args := []any{}
	if user.RoleName == "user" {
		query += ` AND (v.uploaded_by = $1 OR uploader_role.name IN ('admin', 'superadmin'))`
		args = append(args, user.ID)
	} else if user.RoleName != "admin" {
		query += ` AND v.uploaded_by = $1`
		args = append(args, user.ID)
	}
	query += ` ORDER BY v.created_at DESC, v.id DESC`
	rows, err := ctrl.db.QueryContext(c.Request.Context(), query, args...)
	if err != nil {
		replyVideoListError(c, err)
		return
	}
	defer rows.Close()

	videos := make([]videoupload.Summary, 0)
	for rows.Next() {
		var video videoupload.Summary
		if err := rows.Scan(&video.ID, &video.Name, &video.SizeBytes, &video.Status, &video.CreatedAt, &video.ProcessedAt, &video.FailedAt, &video.UploadedBy, &video.UploaderName); err != nil {
			replyVideoListError(c, err)
			return
		}
		videos = append(videos, video)
	}
	if err := rows.Err(); err != nil {
		replyVideoListError(c, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	c.JSON(http.StatusOK, gin.H{"videos": videos})
}

type renameVideoRequest struct {
	Name string `json:"name"`
}

func (ctrl *VideoUploadsController) RenameMine(c *gin.Context) {
	var req renameVideoRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "กรุณาระบุชื่อวิดีโอ"})
		return
	}

	name := strings.TrimSpace(req.Name)
	if name == "" || utf8.RuneCountInString(name) > 255 || !utf8.ValidString(name) || strings.ContainsRune(name, 0) || strings.ContainsAny(name, `/\`) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "กรุณาระบุชื่อวิดีโอที่ถูกต้อง โดยห้ามมี / หรือ \\"})
		return
	}

	user := middleware.GetCurrentUser(c)
	var video videoupload.Summary
	err := ctrl.db.QueryRowContext(c.Request.Context(),
		`UPDATE video_uploads
		 SET original_name = $1
		 WHERE uploaded_by = $2 AND id::text = $3 AND deleted_at IS NULL
		 RETURNING id, original_name, size_bytes, status, created_at`,
		name, user.ID, c.Param("id")).Scan(
		&video.ID, &video.Name, &video.SizeBytes, &video.Status, &video.CreatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		c.JSON(http.StatusNotFound, gin.H{"error": "ไม่พบวิดีโอในรายการของคุณ"})
		return
	}
	if err != nil {
		_ = c.Error(err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "เปลี่ยนชื่อวิดีโอไม่สำเร็จ"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"video": video})
}

func (ctrl *VideoUploadsController) DeleteMine(c *gin.Context) {
	user := middleware.GetCurrentUser(c)
	var id string
	err := ctrl.db.QueryRowContext(c.Request.Context(),
		`UPDATE video_uploads SET deleted_at = NOW()
		 WHERE uploaded_by = $1 AND id::text = $2 AND deleted_at IS NULL
		 RETURNING id`, user.ID, c.Param("id")).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		c.JSON(http.StatusNotFound, gin.H{"error": "ไม่พบวิดีโอในรายการของคุณ"})
		return
	}
	if err != nil {
		_ = c.Error(err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "ลบวิดีโอออกจากรายการไม่สำเร็จ"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"deleted": true})
}

func replyVideoListError(c *gin.Context, err error) {
	_ = c.Error(err)
	c.JSON(http.StatusInternalServerError, gin.H{"error": "โหลดรายการวิดีโอไม่สำเร็จ"})
}

func (ctrl *VideoUploadsController) Upload(c *gin.Context) {
	if c.Request.ContentLength > maxVideoBytes+(1<<20) {
		c.JSON(http.StatusRequestEntityTooLarge, gin.H{"error": "วิดีโอต้องมีขนาดไม่เกิน 1 GB"})
		return
	}
	reader, err := c.Request.MultipartReader()
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "กรุณาแนบไฟล์วิดีโอ"})
		return
	}
	part, err := reader.NextPart()
	if err != nil {
		replyUploadReadError(c)
		return
	}

	name := filepath.Base(strings.ReplaceAll(part.FileName(), "\\", "/"))
	ext := strings.ToLower(filepath.Ext(name))

	displayName := name
	if part.FormName() != "video" || (ext != ".mp4" && ext != ".mov") ||
		len(name) > 255 || !utf8.ValidString(name) || strings.ContainsRune(name, 0) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "กรุณาเลือกไฟล์ MP4 หรือ MOV ที่มีชื่อไฟล์ถูกต้อง"})
		return
	}
	header := make([]byte, 8)
	if _, err := io.ReadFull(part, header); err != nil || !hasVideoContainerHeader(header) {
		c.JSON(http.StatusUnsupportedMediaType, gin.H{"error": "ไฟล์นี้ไม่ใช่วิดีโอ MP4 หรือ MOV ที่รองรับ"})
		return
	}

	if err := os.MkdirAll(ctrl.dir, 0700); err != nil {
		replyUploadStorageError(c, err)
		return
	}
	file, err := os.CreateTemp(ctrl.dir, "video-*"+ext)
	if err != nil {
		replyUploadStorageError(c, err)
		return
	}
	saved := false
	defer func() {
		if !saved {
			_ = os.Remove(file.Name())
		}
	}()
	contentHash := sha256.New()
	size, err := copyVideoWithLimit(io.MultiWriter(file, contentHash), io.MultiReader(bytes.NewReader(header), part), maxVideoBytes)
	closeErr := file.Close()
	if err != nil {
		var pathErr *os.PathError
		if errors.As(err, &pathErr) {
			replyUploadStorageError(c, err)
		} else {
			replyUploadReadError(c)
		}
		return
	}
	if closeErr != nil {
		replyUploadStorageError(c, closeErr)
		return
	}
	if size > maxVideoBytes {
		c.JSON(http.StatusRequestEntityTooLarge, gin.H{"error": "วิดีโอต้องมีขนาดไม่เกิน 1 GB"})
		return
	}
	hasDisplayName := false

	for {
		nextPart, err := reader.NextPart()

		if err == io.EOF {
			break
		}

		if err != nil {
			replyUploadReadError(c)
			return
		}

		if nextPart.FormName() != "display_name" ||
			nextPart.FileName() != "" ||
			hasDisplayName {
			replyUploadReadError(c)
			return
		}

		hasDisplayName = true

		data, err := io.ReadAll(io.LimitReader(nextPart, 1025))
		if err != nil || len(data) > 1024 {
			c.JSON(http.StatusBadRequest, gin.H{
				"error": "ชื่อวิดีโอไม่ถูกต้อง",
			})
			return
		}

		customName := strings.TrimSpace(string(data))

		if customName == "" ||
			utf8.RuneCountInString(customName) > 255 ||
			!utf8.ValidString(customName) ||
			strings.ContainsRune(customName, 0) ||
			strings.ContainsAny(customName, `/\`) {

			c.JSON(http.StatusBadRequest, gin.H{
				"error": "กรุณาระบุชื่อวิดีโอที่ถูกต้อง โดยห้ามมี / หรือ \\",
			})
			return
		}

		displayName = customName
	}

	user := middleware.GetCurrentUser(c)
	tx, err := ctrl.db.BeginTx(c.Request.Context(), nil)
	if err != nil {
		replyUploadStorageError(c, err)
		return
	}
	defer tx.Rollback()
	// Serialize uploads from this account so concurrent requests cannot both pass the duplicate check.
	if _, err = tx.ExecContext(c.Request.Context(), `SELECT pg_advisory_xact_lock(hashtext($1))`, user.ID); err != nil {
		replyUploadStorageError(c, err)
		return
	}
	newHash := hex.EncodeToString(contentHash.Sum(nil))
	var existingID string
	err = tx.QueryRowContext(c.Request.Context(),
		`SELECT id FROM video_uploads WHERE uploaded_by = $1 AND content_hash = $2 AND deleted_at IS NULL LIMIT 1`,
		user.ID, newHash).Scan(&existingID)
	if err == nil {
		c.JSON(http.StatusConflict, gin.H{"error": "วิดีโอนี้เคยอัปโหลดแล้ว", "videoId": existingID})
		return
	}
	if !errors.Is(err, sql.ErrNoRows) {
		replyUploadStorageError(c, err)
		return
	}
	// Older uploads have no hash. Compare only candidates with the same size, then cache their hashes.
	rows, err := tx.QueryContext(c.Request.Context(),
		`SELECT id, storage_key FROM video_uploads WHERE uploaded_by = $1 AND size_bytes = $2 AND content_hash IS NULL AND deleted_at IS NULL`, user.ID, size)
	if err != nil {
		replyUploadStorageError(c, err)
		return
	}
	type legacyVideo struct{ id, storageKey string }
	legacy := []legacyVideo{}
	for rows.Next() {
		var candidate legacyVideo
		if err = rows.Scan(&candidate.id, &candidate.storageKey); err != nil {
			break
		}
		legacy = append(legacy, candidate)
	}
	if err == nil {
		err = rows.Err()
	}
	rows.Close()
	if err != nil {
		replyUploadStorageError(c, err)
		return
	}
	for _, candidate := range legacy {
		existingHash, hashErr := hashStoredVideo(filepath.Join(ctrl.dir, candidate.storageKey))
		if errors.Is(hashErr, os.ErrNotExist) {
			continue
		}
		if hashErr != nil {
			replyUploadStorageError(c, hashErr)
			return
		}
		_, err = tx.ExecContext(c.Request.Context(),
			`UPDATE video_uploads SET content_hash = $1 WHERE id = $2 AND NOT EXISTS (
			 SELECT 1 FROM video_uploads WHERE uploaded_by = $3 AND content_hash = $1 AND deleted_at IS NULL)`,
			existingHash, candidate.id, user.ID)
		if err != nil {
			replyUploadStorageError(c, err)
			return
		}
		if existingHash == newHash {
			if err = tx.Commit(); err != nil {
				replyUploadStorageError(c, err)
				return
			}
			c.JSON(http.StatusConflict, gin.H{"error": "วิดีโอนี้เคยอัปโหลดแล้ว", "videoId": candidate.id})
			return
		}
	}
	var id, status string
	err = tx.QueryRowContext(c.Request.Context(),
		`INSERT INTO video_uploads (uploaded_by, original_name, storage_key, size_bytes, content_hash)
		 VALUES ($1, $2, $3, $4, $5)
		 ON CONFLICT (uploaded_by, content_hash) WHERE deleted_at IS NULL AND content_hash IS NOT NULL DO NOTHING
		 RETURNING id, status`,
		user.ID, displayName, filepath.Base(file.Name()), size, newHash,
	).Scan(&id, &status)
	if errors.Is(err, sql.ErrNoRows) {
		c.JSON(http.StatusConflict, gin.H{"error": "วิดีโอนี้เคยอัปโหลดแล้ว"})
		return
	}
	if err != nil {
		replyUploadStorageError(c, err)
		return
	}
	if err = tx.Commit(); err != nil {
		replyUploadStorageError(c, err)
		return
	}
	saved = true
	if ctrl.hub != nil {
		event := services.NotificationEvent{
			ID:   fmt.Sprintf("video:%s:%s", id, status),
			Type: "notification",
			Data: gin.H{
				"id":       fmt.Sprintf("video:%s:%s", id, status),
				"title":    "มีวิดีโอใหม่เข้ามา",
				"message":  displayName,
				"category": "video",
				"severity": status,
			},
		}
		if user.RoleName == "user" {
			ctrl.hub.Publish(user.ID, event)
		}
		rows, queryErr := ctrl.db.QueryContext(c.Request.Context(), `SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id WHERE r.name = 'admin' AND u.is_active`)
		if queryErr == nil {
			var adminIDs []string
			for rows.Next() {
				var adminID string
				if rows.Scan(&adminID) == nil {
					adminIDs = append(adminIDs, adminID)
				}
			}
			if rows.Err() == nil {
				for _, adminID := range adminIDs {
					ctrl.hub.Publish(adminID, event)
				}
			}
			rows.Close()
		}
	}
	c.JSON(http.StatusCreated, gin.H{"id": id, "name": displayName, "sizeBytes": size, "status": status})
}

func hashStoredVideo(path string) (string, error) {
	file, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer file.Close()
	hash := sha256.New()
	if _, err = io.Copy(hash, file); err != nil {
		return "", err
	}
	return hex.EncodeToString(hash.Sum(nil)), nil
}

func copyVideoWithLimit(dst io.Writer, src io.Reader, maxBytes int64) (int64, error) {
	return io.Copy(dst, io.LimitReader(src, maxBytes+1))
}

// MP4 and QuickTime use box headers. Older MOV files may start with media or padding boxes.
func hasVideoContainerHeader(header []byte) bool {
	length := binary.BigEndian.Uint32(header[:4])
	if length > 1 && length < 8 {
		return false
	}
	switch string(header[4:8]) {
	case "ftyp", "moov", "mdat", "wide", "free", "skip":
		return true
	default:
		return false
	}
}

func replyUploadReadError(c *gin.Context) {
	c.JSON(http.StatusBadRequest, gin.H{"error": "กรุณาส่งวิดีโอครั้งละหนึ่งไฟล์ต่อคำขอ"})
}

func replyUploadStorageError(c *gin.Context, err error) {
	_ = c.Error(err)
	c.JSON(http.StatusInternalServerError, gin.H{"error": "บันทึกวิดีโอไม่สำเร็จ กรุณาลองอีกครั้ง"})
}
