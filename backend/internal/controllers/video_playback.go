package controllers

import (
	"database/sql"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"ai-dashcam-patrol/backend/internal/middleware"
	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
)

const playbackAudience = "video-playback"
const playbackLifetime = 2 * time.Hour

func (ctrl *VideoUploadsController) CreatePlayback(c *gin.Context) {
	user := middleware.GetCurrentUser(c)
	id := c.Param("id")
	if _, ok := ctrl.findVideo(c, id, user.ID); !ok {
		return
	}
	token, err := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.RegisteredClaims{
		ID:        id,
		Subject:   user.ID,
		Audience:  jwt.ClaimStrings{playbackAudience},
		ExpiresAt: jwt.NewNumericDate(time.Now().Add(playbackLifetime)),
	}).SignedString(ctrl.playbackKey)
	if err != nil {
		replyPlaybackError(c, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	c.JSON(http.StatusOK, gin.H{"token": token})
}

func (ctrl *VideoUploadsController) ServeVideo(c *gin.Context) {
	claims := &jwt.RegisteredClaims{}
	token, err := jwt.ParseWithClaims(c.Query("token"), claims, func(*jwt.Token) (any, error) {
		return ctrl.playbackKey, nil
	}, jwt.WithValidMethods([]string{jwt.SigningMethodHS256.Alg()}),
		jwt.WithAudience(playbackAudience), jwt.WithExpirationRequired())
	if err != nil || !token.Valid || claims.Subject == "" || claims.ID != c.Param("id") {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "ลิงก์วิดีโอหมดอายุหรือใช้ไม่ได้"})
		return
	}

	key, ok := ctrl.findVideo(c, claims.ID, claims.Subject)
	if !ok {
		return
	}
	var contentType string
	switch strings.ToLower(filepath.Ext(key)) {
	case ".mp4":
		contentType = "video/mp4"
	case ".mov":
		contentType = "video/quicktime"
	default:
		replyVideoNotFound(c)
		return
	}
	if !filepath.IsLocal(key) || filepath.Base(key) != key {
		replyVideoNotFound(c)
		return
	}
	root, err := os.OpenRoot(ctrl.dir)
	if err != nil {
		replyVideoOpenError(c, err)
		return
	}
	defer root.Close()
	file, err := root.Open(key)
	if err != nil {
		replyVideoOpenError(c, err)
		return
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil {
		replyPlaybackError(c, err)
		return
	}
	if !info.Mode().IsRegular() {
		replyVideoNotFound(c)
		return
	}

	c.Header("Content-Type", contentType)
	c.Header("X-Content-Type-Options", "nosniff")
	c.Header("Cache-Control", "private, no-store")
	http.ServeContent(c.Writer, c.Request, key, info.ModTime(), file)
}

func (ctrl *VideoUploadsController) findVideo(c *gin.Context, id, viewer string) (string, bool) {
	if _, err := uuid.Parse(id); err != nil {
		replyVideoNotFound(c)
		return "", false
	}
	var key string
	err := ctrl.db.QueryRowContext(c.Request.Context(),
		`SELECT v.storage_key FROM video_uploads v
		 JOIN users viewer ON viewer.id = $2 JOIN roles role ON role.id = viewer.role_id
		 LEFT JOIN users uploader ON uploader.id = v.uploaded_by
		 LEFT JOIN roles uploader_role ON uploader_role.id = uploader.role_id
		 WHERE v.id = $1 AND v.deleted_at IS NULL AND viewer.is_active
		 AND (v.uploaded_by = viewer.id OR role.name = 'admin'
			OR (role.name = 'user' AND uploader_role.name IN ('admin', 'superadmin')))`, id, viewer,
	).Scan(&key)
	if errors.Is(err, sql.ErrNoRows) {
		replyVideoNotFound(c)
		return "", false
	}
	if err != nil {
		replyPlaybackError(c, err)
		return "", false
	}
	return key, true
}

func replyVideoOpenError(c *gin.Context, err error) {
	if errors.Is(err, os.ErrNotExist) {
		replyVideoNotFound(c)
		return
	}
	replyPlaybackError(c, err)
}

func replyVideoNotFound(c *gin.Context) {
	c.JSON(http.StatusNotFound, gin.H{"error": "ไม่พบวิดีโอนี้"})
}

func replyPlaybackError(c *gin.Context, err error) {
	_ = c.Error(err)
	c.JSON(http.StatusInternalServerError, gin.H{"error": "เปิดวิดีโอไม่สำเร็จ"})
}
