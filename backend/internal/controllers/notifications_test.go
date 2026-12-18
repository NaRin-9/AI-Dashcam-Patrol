package controllers

import (
	"database/sql"
	"encoding/json"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"ai-dashcam-patrol/backend/internal/database"
	"ai-dashcam-patrol/backend/internal/services"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	_ "github.com/lib/pq"
)

func TestVideoStatusAndDeletedReviews(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_DSN")
	if dsn == "" {
		t.Skip("set TEST_DATABASE_DSN for PostgreSQL tests")
	}
	db, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if err := database.Migrate(db); err != nil {
		t.Fatal(err)
	}
	hub := services.NewNotificationHub()
	listener, err := NewNotificationsController(db, hub).ListenVideoStatus(dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()
	owner, admin, other, video := uuid.NewString(), uuid.NewString(), uuid.NewString(), uuid.NewString()
	exec := func(query string, args ...any) {
		t.Helper()
		if _, err := db.Exec(query, args...); err != nil {
			t.Fatal(err)
		}
	}
	defer db.Exec("DELETE FROM users WHERE id IN ($1,$2,$3)", owner, admin, other)
	for id, role := range map[string]string{owner: "user", admin: "admin", other: "user"} {
		exec(`INSERT INTO users(id,username,email,password_hash,role_id)
			SELECT $1,$2,$3,'unused',id FROM roles WHERE name=$4`, id, id, id+"@example.test", role)
	}
	exec(`INSERT INTO video_uploads(id,uploaded_by,original_name,storage_key,size_bytes)
		VALUES($1,$2,'test.mp4',$3,1)`, video, owner, video)
	defer db.Exec("DELETE FROM video_uploads WHERE id=$1", video)
	uploads, stopOwner := hub.Subscribe(owner)
	defer stopOwner()
	admins, stopAdmin := hub.Subscribe(admin)
	defer stopAdmin()
	others, stopOther := hub.Subscribe(other)
	defer stopOther()
	check := func(status string) {
		t.Helper()
		for _, events := range []<-chan services.NotificationEvent{uploads, admins} {
			select {
			case event := <-events:
				if event.ID != "video:"+video+":"+status {
					t.Fatal(event.ID)
				}
			case <-time.After(3 * time.Second):
				t.Fatal("missing event", status)
			}
		}
	}
	for _, status := range []string{"processing", "failed", "processing", "processed"} {
		exec("UPDATE video_uploads SET status=$1 WHERE id=$2", status, video)
		check(status)
		var failed bool
		if err := db.QueryRow("SELECT failed_at IS NOT NULL FROM video_uploads WHERE id=$1", video).Scan(&failed); err != nil || failed != (status == "failed") {
			t.Fatal(status, err)
		}
	}
	var id int64
	err = db.QueryRow(`INSERT INTO detections(video_id,frame_offset_ms,frame_storage_key,risk_level)
		VALUES ($1,0,'frames/test.jpg','pending') RETURNING id`, video).Scan(&id)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Exec("DELETE FROM detections WHERE id=$1", id)
	reviews := services.NewReviewService(db)
	ctx := t.Context()
	if _, err := reviews.GetFrameStorageKey(ctx, id, ""); err != nil {
		t.Fatal(err)
	}
	exec("UPDATE video_uploads SET deleted_at=now() WHERE id=$1", video)
	check("deleted")
	if len(others) != 0 {
		t.Fatal("unrelated user received notifications")
	}
	if _, err := reviews.GetFrameStorageKey(ctx, id, ""); err != sql.ErrNoRows {
		t.Fatalf("deleted frame: %v", err)
	}
	items, err := reviews.ListPending(ctx)
	if err != nil {
		t.Fatal(err)
	}
	for _, item := range items {
		if item.ID == id {
			t.Fatal("deleted frame still pending")
		}
	}
	if err := reviews.Decide(ctx, id, admin, services.ReviewDecision{Decision: "rejected"}); err != services.ErrReviewDetectionNotFound {
		t.Fatalf("deleted review: %v", err)
	}
}

func TestNotificationLevelAndProcessingTime(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_DSN")
	if dsn == "" {
		t.Skip("set TEST_DATABASE_DSN for PostgreSQL tests")
	}
	db, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	db.SetMaxOpenConns(1) // Keep the temporary tables on one connection.
	_, err = db.Exec(`
		CREATE TEMP TABLE video_uploads AS
		SELECT id, 'clip.mp4'::text original_name,
			CASE id WHEN 1 THEN 'processed' WHEN 2 THEN 'processing' WHEN 3 THEN 'failed' ELSE 'queued' END status,
			'2026-12-17 09:00Z'::timestamptz created_at,
			CASE WHEN id=1 THEN '2026-12-17 09:30Z'::timestamptz END processed_at,
			CASE WHEN id=3 THEN '2026-12-17 09:35Z'::timestamptz END failed_at,
			CASE WHEN id IN (1,3) THEN '2026-12-17 09:20Z'::timestamptz END processing_started_at,
			NULL::timestamptz deleted_at, 'u'::text uploaded_by FROM generate_series(1,4) id;
		CREATE TEMP TABLE detections AS SELECT 3 id, 1 video_id, 4 risk_case_id, 'pending'::text risk_level;
		CREATE TEMP TABLE detection_reviews AS SELECT 3 detection_id, 'confirmed'::text decision, now() reviewed_at;
		CREATE TEMP TABLE risk_cases AS SELECT 4 id, 'RISK-3'::text case_code, 'touching'::text risk_level,
			NULL::text review_status, NULL::text review_note, NULL::text status_updated_by,
			now() status_updated_at, now() reviewed_at, now() created_at;`)
	if err != nil {
		t.Fatal(err)
	}
	rec := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(rec)
	c.Request = httptest.NewRequest("GET", "/api/notifications", nil)
	c.Set("userId", "u")
	c.Set("username", "tester")
	c.Set("roleId", 1)
	c.Set("roleName", "user")
	NewNotificationsController(db, nil).List(c)
	var body struct{ Items []notificationItem }
	if rec.Code != 200 || json.Unmarshal(rec.Body.Bytes(), &body) != nil {
		t.Fatal(rec.Body.String())
	}
	items := map[string]notificationItem{}
	for _, item := range body.Items {
		items[item.ID] = item
	}
	if msg := items["risk:3:confirmed"].Message; !strings.HasSuffix(msg, "touching") {
		t.Errorf("expected confirmed level, got %q", msg)
	}
	if len(body.Items) != 10 || len(items) != 10 || strings.Contains(items["video:1:queued"].Message, "รอประมวลผล") {
		t.Fatalf("unexpected history: %+v", body.Items)
	}
	for id, want := range map[string]string{
		"video:1:queued": "09:00", "video:1:processing": "09:20", "video:1:processed": "09:30",
		"video:2:processing": "09:00", "video:3:processing": "09:20", "video:3:failed": "09:35",
		"video:4:queued": "09:00",
	} {
		if got := items[id].Timestamp.UTC().Format("15:04"); got != want {
			t.Errorf("%s: got %s, want %s", id, got, want)
		}
	}
}
