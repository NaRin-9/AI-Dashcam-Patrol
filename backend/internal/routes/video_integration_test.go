package routes_test

import (
	"bytes"
	"encoding/json"
	"errors"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"ai-dashcam-patrol/backend/internal/services"
)

func TestVideoUploadThroughRouter(t *testing.T) {
	db := openTestDB(t)
	owner := seedUser(t, db, "user")
	otherUser := seedUser(t, db, "user")
	dir := t.TempDir()
	router, _ := newTestRouter(t, db, dir)
	request := func(method, path, authorization, contentType string, body *bytes.Buffer) *httptest.ResponseRecorder {
		t.Helper()
		var payload *bytes.Reader
		if body == nil {
			payload = bytes.NewReader(nil)
		} else {
			payload = bytes.NewReader(body.Bytes())
		}
		req := httptest.NewRequest(method, path, payload)
		if authorization != "" {
			req.Header.Set("Authorization", authorization)
		}
		if contentType != "" {
			req.Header.Set("Content-Type", contentType)
		}
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		return rec
	}
	video := append([]byte{0, 0, 0, 20, 'f', 't', 'y', 'p', 'i', 's', 'o', 'm', 0, 0, 0, 0, 'i', 's', 'o'}, 'A')
	upload := func(authorization string) *httptest.ResponseRecorder {
		t.Helper()
		var body bytes.Buffer
		writer := multipart.NewWriter(&body)
		part, err := writer.CreateFormFile("video", "route.mp4")
		if err != nil {
			t.Fatal(err)
		}
		if _, err := part.Write(video); err != nil {
			t.Fatal(err)
		}
		if err := writer.Close(); err != nil {
			t.Fatal(err)
		}
		return request(http.MethodPost, "/api/videos", authorization, writer.FormDataContentType(), &body)
	}
	if got := upload(""); got.Code != http.StatusUnauthorized {
		t.Fatalf("anonymous upload: %d", got.Code)
	}
	first := upload(signBearer(t, owner.ID, owner.Role))
	if first.Code != http.StatusCreated {
		t.Fatalf("upload: %d %s", first.Code, first.Body.String())
	}
	var result struct {
		ID string `json:"id"`
	}
	if err := json.Unmarshal(first.Body.Bytes(), &result); err != nil || result.ID == "" {
		t.Fatalf("upload ID: %s", first.Body.String())
	}
	var key string
	if err := db.QueryRow(`SELECT storage_key FROM video_uploads WHERE id=$1 AND uploaded_by=$2`, result.ID, owner.ID).Scan(&key); err != nil {
		t.Fatal(err)
	}
	stored, err := os.ReadFile(filepath.Join(dir, key))
	if err != nil || !bytes.Equal(stored, video) {
		t.Fatalf("stored video mismatch: %v", err)
	}
	listing := request(http.MethodGet, "/api/videos", signBearer(t, owner.ID, owner.Role), "", nil)
	if listing.Code != http.StatusOK || !strings.Contains(listing.Body.String(), result.ID) {
		t.Fatalf("owner list: %d %s", listing.Code, listing.Body.String())
	}
	other := request(http.MethodGet, "/api/videos", signBearer(t, otherUser.ID, otherUser.Role), "", nil)
	if other.Code != http.StatusOK || strings.Contains(other.Body.String(), result.ID) {
		t.Fatalf("other user's list: %d %s", other.Code, other.Body.String())
	}
	duplicate := upload(signBearer(t, owner.ID, owner.Role))
	if duplicate.Code != http.StatusConflict {
		t.Fatalf("duplicate: %d %s", duplicate.Code, duplicate.Body.String())
	}
	entries, err := os.ReadDir(dir)
	if err != nil || len(entries) != 1 {
		t.Fatalf("stored files after duplicate: %d %v", len(entries), err)
	}
	denied := request(http.MethodDelete, "/api/videos/"+result.ID, signBearer(t, otherUser.ID, otherUser.Role), "", nil)
	if denied.Code == http.StatusOK || denied.Code == http.StatusNoContent {
		t.Fatalf("other user deleted video: %d", denied.Code)
	}
	if _, err := os.Stat(filepath.Join(dir, key)); err != nil {
		t.Fatalf("video removed by other user: %v", err)
	}

	// Rename: other user denied, invalid name rejected, owner succeeds.
	otherRename := request(http.MethodPut, "/api/videos/"+result.ID, signBearer(t, otherUser.ID, otherUser.Role), "application/json", bytes.NewBufferString(`{"name":"stolen.mp4"}`))
	if otherRename.Code != http.StatusNotFound {
		t.Fatalf("other user rename: %d %s", otherRename.Code, otherRename.Body.String())
	}
	badRename := request(http.MethodPut, "/api/videos/"+result.ID, signBearer(t, owner.ID, owner.Role), "application/json", bytes.NewBufferString(`{"name":"bad/name.mp4"}`))
	if badRename.Code != http.StatusBadRequest {
		t.Fatalf("invalid rename: %d %s", badRename.Code, badRename.Body.String())
	}
	renamed := request(http.MethodPut, "/api/videos/"+result.ID, signBearer(t, owner.ID, owner.Role), "application/json", bytes.NewBufferString(`{"name":"renamed-route.mp4"}`))
	if renamed.Code != http.StatusOK {
		t.Fatalf("owner rename: %d %s", renamed.Code, renamed.Body.String())
	}
	var dbName string
	if err := db.QueryRow(`SELECT original_name FROM video_uploads WHERE id=$1`, result.ID).Scan(&dbName); err != nil || dbName != "renamed-route.mp4" {
		t.Fatalf("renamed db value: name=%q err=%v", dbName, err)
	}

	// Playback: other user cannot create token; owner gets token and streams via HEAD/GET.
	otherPlayback := request(http.MethodGet, "/api/videos/"+result.ID+"/playback", signBearer(t, otherUser.ID, otherUser.Role), "", nil)
	if otherPlayback.Code != http.StatusNotFound {
		t.Fatalf("other user playback token: %d %s", otherPlayback.Code, otherPlayback.Body.String())
	}
	playback := request(http.MethodGet, "/api/videos/"+result.ID+"/playback", signBearer(t, owner.ID, owner.Role), "", nil)
	if playback.Code != http.StatusOK {
		t.Fatalf("owner playback token: %d %s", playback.Code, playback.Body.String())
	}
	var playbackResp struct {
		Token string `json:"token"`
	}
	if err := json.Unmarshal(playback.Body.Bytes(), &playbackResp); err != nil || playbackResp.Token == "" {
		t.Fatalf("decode playback token: %v %s", err, playback.Body.String())
	}
	if got := playback.Header().Get("Cache-Control"); got != "no-store" {
		t.Fatalf("playback Cache-Control: %q", got)
	}

	contentPath := "/api/videos/" + result.ID + "/content?token=" + url.QueryEscape(playbackResp.Token)
	if unauthContent := request(http.MethodGet, "/api/videos/"+result.ID+"/content", "", "", nil); unauthContent.Code != http.StatusUnauthorized {
		t.Fatalf("content without token: %d", unauthContent.Code)
	}
	headRec := request(http.MethodHead, contentPath, "", "", nil)
	if headRec.Code != http.StatusOK || headRec.Header().Get("Content-Type") != "video/mp4" || headRec.Header().Get("X-Content-Type-Options") != "nosniff" {
		t.Fatalf("HEAD content: %d headers=%v", headRec.Code, headRec.Header())
	}
	getRec := request(http.MethodGet, contentPath, "", "", nil)
	if getRec.Code != http.StatusOK || !bytes.Equal(getRec.Body.Bytes(), video) {
		t.Fatalf("GET content mismatch: code=%d len=%d", getRec.Code, getRec.Body.Len())
	}

	// Range request returns 206 Partial Content with the exact byte slice and Content-Range header.
	rangeReq := httptest.NewRequest(http.MethodGet, contentPath, nil)
	rangeReq.Header.Set("Range", "bytes=4-11")
	rangeRec := httptest.NewRecorder()
	router.ServeHTTP(rangeRec, rangeReq)
	if rangeRec.Code != http.StatusPartialContent || !bytes.Equal(rangeRec.Body.Bytes(), video[4:12]) {
		t.Fatalf("Range GET content mismatch: code=%d body=%q want=%q", rangeRec.Code, rangeRec.Body.Bytes(), video[4:12])
	}
	if !strings.HasPrefix(rangeRec.Header().Get("Content-Range"), "bytes 4-11/") {
		t.Fatalf("unexpected Content-Range header: %q", rangeRec.Header().Get("Content-Range"))
	}

	// Playback token issued for result.ID cannot be replayed against another video ID.
	tamperedPath := "/api/videos/00000000-0000-0000-0000-000000000000/content?token=" + url.QueryEscape(playbackResp.Token)
	if tamperedRec := request(http.MethodGet, tamperedPath, "", "", nil); tamperedRec.Code != http.StatusUnauthorized {
		t.Fatalf("replayed playback token on different video ID: got %d, want 401", tamperedRec.Code)
	}

	// Owner delete: soft deletes row and blocks subsequent access.
	deleted := request(http.MethodDelete, "/api/videos/"+result.ID, signBearer(t, owner.ID, owner.Role), "", nil)
	if deleted.Code != http.StatusOK {
		t.Fatalf("owner delete: %d %s", deleted.Code, deleted.Body.String())
	}
	afterDeleteList := request(http.MethodGet, "/api/videos", signBearer(t, owner.ID, owner.Role), "", nil)
	if afterDeleteList.Code != http.StatusOK || strings.Contains(afterDeleteList.Body.String(), result.ID) {
		t.Fatalf("deleted video still listed: %d %s", afterDeleteList.Code, afterDeleteList.Body.String())
	}
	if rec := request(http.MethodPut, "/api/videos/"+result.ID, signBearer(t, owner.ID, owner.Role), "application/json", bytes.NewBufferString(`{"name":"after-delete.mp4"}`)); rec.Code != http.StatusNotFound {
		t.Fatalf("rename after delete: %d", rec.Code)
	}
	if rec := request(http.MethodGet, "/api/videos/"+result.ID+"/playback", signBearer(t, owner.ID, owner.Role), "", nil); rec.Code != http.StatusNotFound {
		t.Fatalf("playback after delete: %d", rec.Code)
	}
	if rec := request(http.MethodGet, contentPath, "", "", nil); rec.Code != http.StatusNotFound {
		t.Fatalf("content after delete: %d", rec.Code)
	}
	if rec := request(http.MethodDelete, "/api/videos/"+result.ID, signBearer(t, owner.ID, owner.Role), "", nil); rec.Code != http.StatusNotFound {
		t.Fatalf("second delete: %d", rec.Code)
	}

	// Cleanup: before retention window file remains; after retention window file is removed and files_cleaned_at is set.
	if err := services.CleanExpiredVideos(db, dir); err != nil {
		t.Fatalf("cleanup before expiry: %v", err)
	}
	if _, err := os.Stat(filepath.Join(dir, key)); err != nil {
		t.Fatalf("file removed before retention window: %v", err)
	}
	if _, err := db.Exec(`UPDATE video_uploads SET deleted_at = NOW() - INTERVAL '1441 hours' WHERE id = $1`, result.ID); err != nil {
		t.Fatalf("backdate deleted_at: %v", err)
	}
	if err := services.CleanExpiredVideos(db, dir); err != nil {
		t.Fatalf("cleanup after expiry: %v", err)
	}
	if _, err := os.Stat(filepath.Join(dir, key)); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("expected file removed after cleanup, got %v", err)
	}
	var cleaned bool
	if err := db.QueryRow(`SELECT files_cleaned_at IS NOT NULL FROM video_uploads WHERE id=$1`, result.ID).Scan(&cleaned); err != nil || !cleaned {
		t.Fatalf("expected files_cleaned_at to be set: cleaned=%v err=%v", cleaned, err)
	}
}
