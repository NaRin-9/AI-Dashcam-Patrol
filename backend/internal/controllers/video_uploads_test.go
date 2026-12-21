package controllers

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"ai-dashcam-patrol/backend/internal/database"
	"github.com/google/uuid"
	_ "github.com/lib/pq"

	"github.com/gin-gonic/gin"
)

func TestUploadWithRealDatabase(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_DSN")
	if dsn == "" {
		t.Skip("set TEST_DATABASE_DSN to run the real database test")
	}
	db, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if err := db.Ping(); err != nil {
		t.Fatal(err)
	}
	if err := database.Migrate(db); err != nil {
		t.Fatal(err)
	}
	username := "upload_test_" + uuid.NewString()
	var userID string
	err = db.QueryRow(`INSERT INTO users (username, email, password_hash, role_id)
		VALUES ($1, $2, 'unused', (SELECT id FROM roles WHERE name = 'user')) RETURNING id`,
		username, username+"@example.test").Scan(&userID)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = db.Exec(`DELETE FROM video_uploads WHERE uploaded_by = $1`, userID)
		_, _ = db.Exec(`DELETE FROM users WHERE id = $1`, userID)
	})
	ctrl := NewVideoUploadsController(db, t.TempDir(), "test-secret", nil)
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.POST("/api/videos", func(c *gin.Context) {
		c.Set("userId", userID)
		c.Set("username", username)
		c.Set("roleId", 1)
		c.Set("roleName", "user")
		ctrl.Upload(c)
	})
	video := func(last byte) []byte {
		return append([]byte{0, 0, 0, 20, 'f', 't', 'y', 'p', 'i', 's', 'o', 'm', 0, 0, 0, 0, 'i', 's', 'o'}, last)
	}
	upload := func(name string, content []byte) *httptest.ResponseRecorder {
		t.Helper()
		var body bytes.Buffer
		writer := multipart.NewWriter(&body)
		part, err := writer.CreateFormFile("video", name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := part.Write(content); err != nil {
			t.Fatal(err)
		}
		if err := writer.Close(); err != nil {
			t.Fatal(err)
		}
		request := httptest.NewRequest(http.MethodPost, "/api/videos", &body)
		request.Header.Set("Content-Type", writer.FormDataContentType())
		response := httptest.NewRecorder()
		router.ServeHTTP(response, request)
		return response
	}
	first := upload("first.mp4", video('A'))
	if first.Code != http.StatusCreated {
		t.Fatalf("first upload: %d %s", first.Code, first.Body.String())
	}
	if _, err := db.Exec(`INSERT INTO video_uploads (uploaded_by, original_name, storage_key, size_bytes, content_hash)
		SELECT uploaded_by, original_name, 'direct-duplicate', size_bytes, content_hash
		FROM video_uploads WHERE uploaded_by = $1 LIMIT 1`, userID); err == nil {
		t.Fatal("database must reject a second active row with the same owner and content hash")
	}
	duplicate := upload("renamed.mov", video('A'))
	if duplicate.Code != http.StatusConflict {
		t.Fatalf("duplicate: %d %s", duplicate.Code, duplicate.Body.String())
	}
	var duplicateBody struct {
		VideoID string `json:"videoId"`
	}
	if err := json.Unmarshal(duplicate.Body.Bytes(), &duplicateBody); err != nil || duplicateBody.VideoID == "" {
		t.Fatalf("missing existing video ID: %s", duplicate.Body.String())
	}
	different := upload("first.mp4", video('B'))
	if different.Code != http.StatusCreated {
		t.Fatalf("same name, different content: %d %s", different.Code, different.Body.String())
	}
	var hashed int
	if err := db.QueryRow(`SELECT count(*) FROM video_uploads WHERE uploaded_by = $1 AND content_hash IS NOT NULL`, userID).Scan(&hashed); err != nil || hashed != 2 {
		t.Fatalf("expected two hashed rows, got %d: %v", hashed, err)
	}
	legacyKey := "legacy-" + uuid.NewString() + ".mp4"
	legacyPath := filepath.Join(ctrl.dir, legacyKey)
	if err := os.WriteFile(legacyPath, video('C'), 0600); err != nil {
		t.Fatal(err)
	}
	var legacyID string
	if err := db.QueryRow(`INSERT INTO video_uploads (uploaded_by, original_name, storage_key, size_bytes) VALUES ($1, $2, $3, $4) RETURNING id`, userID, "legacy.mp4", legacyKey, len(video('C'))).Scan(&legacyID); err != nil {
		t.Fatal(err)
	}
	legacyDuplicate := upload("legacy-renamed.mp4", video('C'))
	if legacyDuplicate.Code != http.StatusConflict {
		t.Fatalf("legacy duplicate: %d %s", legacyDuplicate.Code, legacyDuplicate.Body.String())
	}
	var legacyHash sql.NullString
	if err := db.QueryRow(`SELECT content_hash FROM video_uploads WHERE id = $1`, legacyID).Scan(&legacyHash); err != nil || !legacyHash.Valid {
		t.Fatalf("legacy hash not cached: %v", err)
	}
}

func TestUploadRejectsOversizedRequestBeforeReadingBody(t *testing.T) {
	gin.SetMode(gin.TestMode)
	request := httptest.NewRequest(http.MethodPost, "/api/videos", nil)
	request.ContentLength = maxVideoBytes + (1 << 20) + 1
	response := httptest.NewRecorder()
	ctx, _ := gin.CreateTestContext(response)
	ctx.Request = request
	(&VideoUploadsController{}).Upload(ctx)
	if response.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("expected 413, got %d: %s", response.Code, response.Body.String())
	}
}

func TestCopyVideoWithLimitStopsBeforeWritingTheWholeOversizedFile(t *testing.T) {
	var stored bytes.Buffer
	size, err := copyVideoWithLimit(&stored, bytes.NewBufferString("123456789012"), 8)
	if err != nil {
		t.Fatal(err)
	}
	if size != 9 || stored.Len() != 9 {
		t.Fatalf("expected 9 bytes at the limit boundary, got %d", size)
	}
}

func TestHashStoredVideoComparesContentRatherThanName(t *testing.T) {
	dir := t.TempDir()
	write := func(name, content string) string {
		t.Helper()
		path := filepath.Join(dir, name)
		if err := os.WriteFile(path, []byte(content), 0600); err != nil {
			t.Fatal(err)
		}
		return path
	}
	first := write("first.mp4", "same video bytes")
	renamed := write("renamed.mov", "same video bytes")
	different := write("other.mp4", "same video byteX")
	firstHash, err := hashStoredVideo(first)
	if err != nil {
		t.Fatal(err)
	}
	renamedHash, err := hashStoredVideo(renamed)
	if err != nil {
		t.Fatal(err)
	}
	differentHash, err := hashStoredVideo(different)
	if err != nil {
		t.Fatal(err)
	}
	if firstHash != renamedHash {
		t.Fatal("identical content with different names must match")
	}
	if firstHash == differentHash {
		t.Fatal("different content must not match")
	}
}
