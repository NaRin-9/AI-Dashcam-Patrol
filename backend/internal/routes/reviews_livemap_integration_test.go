package routes_test

import (
	"bytes"
	"encoding/json"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"ai-dashcam-patrol/backend/internal/entities/detectionreview"
	"ai-dashcam-patrol/backend/internal/entities/livemap"
)

func makeTestPNG(t *testing.T, c color.Color) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, 2, 2))
	for y := 0; y < 2; y++ {
		for x := 0; x < 2; x++ {
			img.Set(x, y, c)
		}
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		t.Fatalf("encode test png: %v", err)
	}
	return buf.Bytes()
}

func doMultipartStatusRequest(t *testing.T, router http.Handler, path, bearer, status, note, filename string, imgBytes []byte) *httptest.ResponseRecorder {
	t.Helper()
	var body bytes.Buffer
	w := multipart.NewWriter(&body)
	if err := w.WriteField("status", status); err != nil {
		t.Fatalf("write status field: %v", err)
	}
	if err := w.WriteField("note", note); err != nil {
		t.Fatalf("write note field: %v", err)
	}
	part, err := w.CreateFormFile("photo", filename)
	if err != nil {
		t.Fatalf("create photo part: %v", err)
	}
	if _, err := part.Write(imgBytes); err != nil {
		t.Fatalf("write photo bytes: %v", err)
	}
	if err := w.Close(); err != nil {
		t.Fatalf("close multipart writer: %v", err)
	}
	req := httptest.NewRequest(http.MethodPut, path, &body)
	req.Header.Set("Content-Type", w.FormDataContentType())
	if bearer != "" {
		req.Header.Set("Authorization", bearer)
	}
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	return rec
}

func TestReviewsAndRiskCaseWorkflowThroughRouter(t *testing.T) {
	db := openTestDB(t)
	uploader := seedUser(t, db, "user")
	admin := seedUser(t, db, "admin")
	dir := t.TempDir()
	router, _ := newTestRouter(t, db, dir)

	userBearer := signBearer(t, uploader.ID, uploader.Role)
	adminBearer := signBearer(t, admin.ID, admin.Role)

	// Seed video_uploads row.
	var videoID string
	err := db.QueryRow(
		`INSERT INTO video_uploads (uploaded_by, original_name, storage_key, size_bytes, status)
		 VALUES ($1, 'patrol.mp4', $2, 128, 'processed')
		 RETURNING id`,
		uploader.ID, "video-review-"+uploader.ID+".mp4",
	).Scan(&videoID)
	if err != nil {
		t.Fatalf("seed video_uploads: %v", err)
	}

	// Write frame image files on disk under frames/...
	framePNG := makeTestPNG(t, color.RGBA{R: 255, G: 0, B: 0, A: 255})
	confirmFrameKey := "frames/" + videoID + "/confirm-wire.png"
	rejectFrameKey := "frames/" + videoID + "/reject-wire.png"
	evidenceFrameKey := "frames/" + videoID + "/confirm-pole.jpg"
	for _, key := range []string{confirmFrameKey, rejectFrameKey, evidenceFrameKey} {
		full := filepath.Join(dir, key)
		if err := os.MkdirAll(filepath.Dir(full), 0o700); err != nil {
			t.Fatalf("mkdir frame dir: %v", err)
		}
		if err := os.WriteFile(full, framePNG, 0o600); err != nil {
			t.Fatalf("write frame file: %v", err)
		}
	}

	// Seed two detections (one to confirm, one to reject) and one evidence row.
	var confirmDetID, rejectDetID int64
	if err := db.QueryRow(
		`INSERT INTO detections (video_id, frame_offset_ms, frame_storage_key, risk_level, confidence, camera_latitude, camera_longitude, model_version, event_key)
		 VALUES ($1, 1000, $2, 'near', 0.91, 13.7563, 100.5018, 'v1', 'evt-confirm')
		 RETURNING id`,
		videoID, confirmFrameKey,
	).Scan(&confirmDetID); err != nil {
		t.Fatalf("seed confirm detection: %v", err)
	}
	if err := db.QueryRow(
		`INSERT INTO detections (video_id, frame_offset_ms, frame_storage_key, risk_level, confidence, camera_latitude, camera_longitude, model_version, event_key)
		 VALUES ($1, 2000, $2, 'touching', 0.82, 13.7600, 100.5100, 'v1', 'evt-reject')
		 RETURNING id`,
		videoID, rejectFrameKey,
	).Scan(&rejectDetID); err != nil {
		t.Fatalf("seed reject detection: %v", err)
	}
	if _, err := db.Exec(
		`INSERT INTO detection_evidence (detection_id, tag, frame_offset_ms, frame_storage_key)
		 VALUES ($1, 'pole', 1200, $2)`,
		confirmDetID, evidenceFrameKey,
	); err != nil {
		t.Fatalf("seed detection_evidence: %v", err)
	}

	confirmCaseCode := fmt.Sprintf("RISK-%d", confirmDetID)
	rejectCaseCode := fmt.Sprintf("RISK-%d", rejectDetID)
	t.Cleanup(func() {
		_, _ = db.Exec(`DELETE FROM detection_reviews WHERE detection_id IN ($1, $2)`, confirmDetID, rejectDetID)
		_, _ = db.Exec(`DELETE FROM detections WHERE id IN ($1, $2)`, confirmDetID, rejectDetID)
		_, _ = db.Exec(`DELETE FROM risk_cases WHERE case_code IN ($1, $2)`, confirmCaseCode, rejectCaseCode)
	})

	// Admin GET /api/reviews lists both pending detections (and evidence).
	listRec := doJSONRequest(t, router, http.MethodGet, "/api/reviews", nil, adminBearer)
	if listRec.Code != http.StatusOK {
		t.Fatalf("GET /api/reviews: got %d body=%s", listRec.Code, listRec.Body.String())
	}
	var pendingBody struct {
		Items []detectionreview.PendingReviewItem `json:"items"`
	}
	if err := json.Unmarshal(listRec.Body.Bytes(), &pendingBody); err != nil {
		t.Fatalf("decode /api/reviews: %v", err)
	}
	foundConfirm, foundReject := false, false
	for _, item := range pendingBody.Items {
		if item.ID == confirmDetID {
			foundConfirm = true
			if !item.HasFrame || len(item.Evidence) == 0 {
				t.Fatalf("expected frame and evidence on confirm item: %+v", item)
			}
		}
		if item.ID == rejectDetID {
			foundReject = true
		}
	}
	if !foundConfirm || !foundReject {
		t.Fatalf("expected both seeded detections in pending reviews: confirm=%v reject=%v", foundConfirm, foundReject)
	}

	// Admin GET /api/reviews/:id/frame serves the frame bytes.
	frameRec := doJSONRequest(t, router, http.MethodGet, fmt.Sprintf("/api/reviews/%d/frame", confirmDetID), nil, adminBearer)
	if frameRec.Code != http.StatusOK || !bytes.Equal(frameRec.Body.Bytes(), framePNG) {
		t.Fatalf("GET /api/reviews/:id/frame: code=%d len=%d", frameRec.Code, frameRec.Body.Len())
	}

	// Non-admin cannot decide reviews.
	if rec := doJSONRequest(t, router, http.MethodPost, fmt.Sprintf("/api/reviews/%d/decision", confirmDetID), map[string]any{
		"decision":  "confirmed",
		"riskLevel": "touching",
	}, userBearer); rec.Code != http.StatusForbidden {
		t.Fatalf("user decision should be 403, got %d", rec.Code)
	}

	// Admin confirms first detection with updated coordinates and risk level.
	confirmLat, confirmLng := 13.7580, 100.5050
	confirmRec := doJSONRequest(t, router, http.MethodPost, fmt.Sprintf("/api/reviews/%d/decision", confirmDetID), map[string]any{
		"decision":  "confirmed",
		"riskLevel": "touching",
		"latitude":  confirmLat,
		"longitude": confirmLng,
		"note":      "confirmed hazard",
	}, adminBearer)
	if confirmRec.Code != http.StatusOK {
		t.Fatalf("confirm detection: got %d body=%s", confirmRec.Code, confirmRec.Body.String())
	}

	// Duplicate decision returns 409.
	if rec := doJSONRequest(t, router, http.MethodPost, fmt.Sprintf("/api/reviews/%d/decision", confirmDetID), map[string]any{
		"decision": "rejected",
	}, adminBearer); rec.Code != http.StatusConflict {
		t.Fatalf("duplicate decision: got %d, want 409", rec.Code)
	}

	// Admin rejects second detection.
	rejectRec := doJSONRequest(t, router, http.MethodPost, fmt.Sprintf("/api/reviews/%d/decision", rejectDetID), map[string]any{
		"decision": "rejected",
		"note":     "false positive",
	}, adminBearer)
	if rejectRec.Code != http.StatusOK {
		t.Fatalf("reject detection: got %d body=%s", rejectRec.Code, rejectRec.Body.String())
	}

	// Confirmed case frame is accessible to authenticated users.
	caseFrameRec := doJSONRequest(t, router, http.MethodGet, "/api/risk-cases/"+confirmCaseCode+"/frame", nil, userBearer)
	if caseFrameRec.Code != http.StatusOK || !bytes.Equal(caseFrameRec.Body.Bytes(), framePNG) {
		t.Fatalf("GET /api/risk-cases/:id/frame: code=%d len=%d", caseFrameRec.Code, caseFrameRec.Body.Len())
	}

	// Rejected detection must NOT appear in /api/live-map.
	mapRec := doJSONRequest(t, router, http.MethodGet, "/api/live-map", nil, userBearer)
	if mapRec.Code != http.StatusOK {
		t.Fatalf("GET /api/live-map: got %d body=%s", mapRec.Code, mapRec.Body.String())
	}
	var liveMapResp livemap.LiveMap
	if err := json.Unmarshal(mapRec.Body.Bytes(), &liveMapResp); err != nil {
		t.Fatalf("decode /api/live-map: %v", err)
	}
	hasConfirm, hasReject := false, false
	for _, c := range liveMapResp.Cases {
		if c.ID == confirmCaseCode {
			hasConfirm = true
		}
		if c.ID == rejectCaseCode {
			hasReject = true
		}
	}
	if !hasConfirm || hasReject {
		t.Fatalf("live-map mismatch: hasConfirm=%v hasReject=%v", hasConfirm, hasReject)
	}

	// User transitions case open -> in_progress -> resolved (with resolution photo).
	if rec := doJSONRequest(t, router, http.MethodPut, "/api/risk-cases/"+confirmCaseCode+"/status", map[string]any{
		"status": "in_progress",
	}, userBearer); rec.Code != http.StatusOK {
		t.Fatalf("update status in_progress: got %d body=%s", rec.Code, rec.Body.String())
	}

	photo1 := makeTestPNG(t, color.RGBA{R: 0, G: 255, B: 0, A: 255})
	if rec := doMultipartStatusRequest(t, router, "/api/risk-cases/"+confirmCaseCode+"/status", userBearer, "resolved", "trimmed branches", "fix1.png", photo1); rec.Code != http.StatusOK {
		t.Fatalf("update status resolved (1): got %d body=%s", rec.Code, rec.Body.String())
	}

	// Resolution photo endpoint serves uploaded photo1.
	photoRec1 := doJSONRequest(t, router, http.MethodGet, "/api/risk-cases/"+confirmCaseCode+"/resolution-photo", nil, adminBearer)
	if photoRec1.Code != http.StatusOK || !bytes.Equal(photoRec1.Body.Bytes(), photo1) {
		t.Fatalf("GET resolution-photo (1): code=%d len=%d", photoRec1.Code, photoRec1.Body.Len())
	}

	// Admin requests rework (requires note), sending status back to in_progress.
	if rec := doJSONRequest(t, router, http.MethodPut, "/api/risk-cases/"+confirmCaseCode+"/review", map[string]any{
		"decision": "rework",
		"note":     "need clearer photo",
	}, adminBearer); rec.Code != http.StatusOK {
		t.Fatalf("admin rework review: got %d body=%s", rec.Code, rec.Body.String())
	}

	// User re-submits resolved with photo2.
	photo2 := makeTestPNG(t, color.RGBA{R: 0, G: 0, B: 255, A: 255})
	if rec := doMultipartStatusRequest(t, router, "/api/risk-cases/"+confirmCaseCode+"/status", userBearer, "resolved", "retaken clear photo", "fix2.png", photo2); rec.Code != http.StatusOK {
		t.Fatalf("update status resolved (2): got %d body=%s", rec.Code, rec.Body.String())
	}

	// Admin approves the resolved case.
	if rec := doJSONRequest(t, router, http.MethodPut, "/api/risk-cases/"+confirmCaseCode+"/review", map[string]any{
		"decision": "approved",
		"note":     "looks good",
	}, adminBearer); rec.Code != http.StatusOK {
		t.Fatalf("admin approve review: got %d body=%s", rec.Code, rec.Body.String())
	}

	// Invalid state transitions: reviewing an already-approved case or moving an approved case backward must return 409 Conflict.
	if rec := doJSONRequest(t, router, http.MethodPut, "/api/risk-cases/"+confirmCaseCode+"/review", map[string]any{
		"decision": "rework",
		"note":     "too late",
	}, adminBearer); rec.Code != http.StatusConflict {
		t.Fatalf("re-reviewing approved case: got %d, want 409", rec.Code)
	}
	if rec := doJSONRequest(t, router, http.MethodPut, "/api/risk-cases/"+confirmCaseCode+"/status", map[string]any{
		"status": "in_progress",
	}, userBearer); rec.Code != http.StatusConflict {
		t.Fatalf("reverting approved case to in_progress: got %d, want 409", rec.Code)
	}
	if rec := doMultipartStatusRequest(t, router, "/api/risk-cases/"+confirmCaseCode+"/status", userBearer, "resolved", "resubmit after approve", "fix3.png", photo2); rec.Code != http.StatusConflict {
		t.Fatalf("re-resolving already resolved/approved case: got %d, want 409", rec.Code)
	}
	// Rework without a note must fail validation (400 Bad Request).
	if rec := doJSONRequest(t, router, http.MethodPut, "/api/risk-cases/"+confirmCaseCode+"/review", map[string]any{
		"decision": "rework",
		"note":     "   ",
	}, adminBearer); rec.Code != http.StatusBadRequest {
		t.Fatalf("rework without note: got %d, want 400", rec.Code)
	}

	// Verify updated resolution photo is photo2.
	photoRec2 := doJSONRequest(t, router, http.MethodGet, "/api/risk-cases/"+confirmCaseCode+"/resolution-photo", nil, userBearer)
	if photoRec2.Code != http.StatusOK || !bytes.Equal(photoRec2.Body.Bytes(), photo2) {
		t.Fatalf("GET resolution-photo (2): code=%d len=%d", photoRec2.Code, photoRec2.Body.Len())
	}

	// Verify /api/risk-cases reflects final resolved + approved state.
	casesRec := doJSONRequest(t, router, http.MethodGet, "/api/risk-cases", nil, userBearer)
	if casesRec.Code != http.StatusOK {
		t.Fatalf("GET /api/risk-cases: got %d body=%s", casesRec.Code, casesRec.Body.String())
	}
	var casesBody struct {
		Cases []livemap.RiskCaseMarker `json:"cases"`
	}
	if err := json.Unmarshal(casesRec.Body.Bytes(), &casesBody); err != nil {
		t.Fatalf("decode /api/risk-cases: %v", err)
	}
	var finalCase *livemap.RiskCaseMarker
	for i := range casesBody.Cases {
		if casesBody.Cases[i].ID == confirmCaseCode {
			finalCase = &casesBody.Cases[i]
			break
		}
	}
	if finalCase == nil {
		t.Fatalf("confirmed case %s missing from /api/risk-cases", confirmCaseCode)
	}
	if finalCase.Status != "resolved" || finalCase.ReviewStatus == nil || *finalCase.ReviewStatus != "approved" || !finalCase.HasResolutionPhoto || !finalCase.HasFrame {
		t.Fatalf("unexpected final risk case state: %+v", finalCase)
	}

	// Verify /api/risk-reports returns 200 with items array.
	reportsRec := doJSONRequest(t, router, http.MethodGet, "/api/risk-reports", nil, userBearer)
	if reportsRec.Code != http.StatusOK {
		t.Fatalf("GET /api/risk-reports: got %d body=%s", reportsRec.Code, reportsRec.Body.String())
	}
	var reportsBody struct {
		Items []livemap.RiskSpan `json:"items"`
	}
	if err := json.Unmarshal(reportsRec.Body.Bytes(), &reportsBody); err != nil || reportsBody.Items == nil {
		t.Fatalf("decode /api/risk-reports: err=%v body=%s", err, reportsRec.Body.String())
	}
}
