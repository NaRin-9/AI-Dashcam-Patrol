package routes_test

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"ai-dashcam-patrol/backend/internal/controllers"
	"ai-dashcam-patrol/backend/internal/database"
	"github.com/google/uuid"
)

func TestNotificationAndAIReadRoutes(t *testing.T) {
	db := openTestDB(t)
	owner := seedUser(t, db, "user")
	other := seedUser(t, db, "user")
	admin := seedUser(t, db, "admin")
	_, err := db.Exec(`INSERT INTO video_uploads (uploaded_by,original_name,storage_key,size_bytes,status) VALUES ($1,'realtime.mp4',$2,20,'queued')`, owner.ID, uuid.NewString()+".mp4")
	if err != nil {
		t.Fatal(err)
	}
	router, _ := newTestRouter(t, db, t.TempDir())
	get := func(path, token string) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(http.MethodGet, path, nil)
		if token != "" {
			req.Header.Set("Authorization", token)
		}
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		return rec
	}
	for _, u := range []testUser{owner, other, admin} {
		response := get("/api/notifications", signBearer(t, u.ID, u.Role))
		if response.Code != http.StatusOK {
			t.Fatalf("notifications for %s: %d %s", u.Role, response.Code, response.Body.String())
		}
		hasVideo := strings.Contains(response.Body.String(), "realtime.mp4")
		if hasVideo != (u.ID == owner.ID || u.ID == admin.ID) {
			t.Fatalf("notification visibility for %s: %s", u.ID, response.Body.String())
		}
	}
	preference := func(enabled bool) {
		t.Helper()
		payload := []byte(`{"videoUploads":false}`)
		if enabled {
			payload = []byte(`{"videoUploads":true}`)
		}
		req := httptest.NewRequest(http.MethodPut, "/api/users/me/notification-preferences", bytes.NewReader(payload))
		req.Header.Set("Authorization", signBearer(t, owner.ID, owner.Role))
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("update preference: %d %s", rec.Code, rec.Body.String())
		}
		got := get("/api/users/me/notification-preferences", signBearer(t, owner.ID, owner.Role))
		if got.Code != http.StatusOK || !strings.Contains(got.Body.String(), `"videoUploads":`+map[bool]string{true: "true", false: "false"}[enabled]) {
			t.Fatalf("preference: %d %s", got.Code, got.Body.String())
		}
	}
	preference(false)
	preference(true)
	conn, err := db.Conn(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	if _, err := conn.ExecContext(context.Background(), `SELECT pg_advisory_lock(72894301)`); err != nil {
		t.Fatal(err)
	}
	defer conn.ExecContext(context.Background(), `SELECT pg_advisory_unlock(72894301)`)
	var pid int
	if err := conn.QueryRowContext(context.Background(), `SELECT pg_backend_pid()`).Scan(&pid); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(`INSERT INTO ai_worker_status(singleton,session_pid,stage,device,progress) VALUES(true,$1,'processing','test','{"percent":50}'::jsonb) ON CONFLICT(singleton) DO UPDATE SET session_pid=$1,stage='processing',device='test',progress='{"percent":50}'::jsonb`, pid); err != nil {
		t.Fatal(err)
	}
	defer db.Exec(`DELETE FROM ai_worker_status WHERE session_pid=$1`, pid)
	if got := get("/api/ai/status", signBearer(t, owner.ID, owner.Role)); got.Code != http.StatusForbidden {
		t.Fatalf("user AI status: %d", got.Code)
	}
	for _, path := range []string{"/api/ai/status", "/api/ai/history"} {
		if got := get(path, signBearer(t, admin.ID, admin.Role)); got.Code != http.StatusOK {
			t.Fatalf("%s: %d %s", path, got.Code, got.Body.String())
		}
		status := get("/api/ai/status", signBearer(t, admin.ID, admin.Role))
		if !strings.Contains(status.Body.String(), `"stage":"processing"`) {
			t.Fatalf("AI worker status: %s", status.Body.String())
		}
	}
}

func TestPostgresVideoNotificationSSE(t *testing.T) {
	db := openTestDB(t)
	owner := seedUser(t, db, "user")
	other := seedUser(t, db, "user")
	admin := seedUser(t, db, "admin")
	var videoID string
	if err := db.QueryRow(`INSERT INTO video_uploads (uploaded_by,original_name,storage_key,size_bytes,status) VALUES ($1,'trigger.mp4',$2,20,'queued') RETURNING id`, owner.ID, uuid.NewString()+".mp4").Scan(&videoID); err != nil {
		t.Fatal(err)
	}
	router, hub := newTestRouter(t, db, t.TempDir())
	listener, err := controllers.NewNotificationsController(db, hub).ListenVideoStatus(database.TestDatabaseDSN(t))
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()
	server := httptest.NewServer(router)
	defer server.Close()
	type stream struct {
		body   *http.Response
		cancel context.CancelFunc
		lines  chan string
		errors chan error
	}
	connect := func(u testUser) stream {
		t.Helper()
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, server.URL+"/api/notifications/stream", nil)
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Authorization", signBearer(t, u.ID, u.Role))
		response, err := server.Client().Do(req)
		if err != nil {
			t.Fatal(err)
		}
		if response.StatusCode != http.StatusOK {
			t.Fatalf("SSE status: %d", response.StatusCode)
		}
		lines := make(chan string, 16)
		errors := make(chan error, 1)
		go func() {
			defer close(lines)
			scanner := bufio.NewScanner(response.Body)
			for scanner.Scan() {
				select {
				case lines <- scanner.Text():
				case <-ctx.Done():
					return
				}
			}
			if err := scanner.Err(); err != nil && ctx.Err() == nil {
				errors <- err
			}
		}()
		select {
		case line := <-lines:
			if line != ": connected" {
				t.Fatalf("SSE greeting: %q", line)
			}
		case <-ctx.Done():
			t.Fatal("SSE connection timed out")
		}
		return stream{response, cancel, lines, errors}
	}
	ownerStream, otherStream, adminStream := connect(owner), connect(other), connect(admin)
	defer func() {
		for _, s := range []stream{ownerStream, otherStream, adminStream} {
			s.cancel()
			s.body.Body.Close()
		}
	}()
	if _, err := db.Exec(`UPDATE video_uploads SET status='processing' WHERE id=$1`, videoID); err != nil {
		t.Fatal(err)
	}
	want := "id: video:" + videoID + ":processing"
	for _, s := range []stream{ownerStream, adminStream} {
		found := false
		deadline := time.After(3 * time.Second)
		for !found {
			select {
			case line, ok := <-s.lines:
				if !ok {
					select {
					case err := <-s.errors:
						t.Fatalf("read SSE stream: %v", err)
					default:
						t.Fatal("SSE stream closed before event")
					}
				}
				if line == want {
					found = true
				}
			case <-deadline:
				t.Fatalf("missing SSE event %s", want)
			}
		}
	}
	select {
	case line := <-otherStream.lines:
		if line != "" {
			t.Fatalf("other user received event: %q", line)
		}
	case <-time.After(200 * time.Millisecond):
	}
}

func TestAIStatusSSEThroughRouter(t *testing.T) {
	db := openTestDB(t)
	admin := seedUser(t, db, "admin")
	router, _ := newTestRouter(t, db, t.TempDir())
	server := httptest.NewServer(router)
	defer server.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, server.URL+"/api/ai/status/stream", nil)
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Authorization", signBearer(t, admin.ID, admin.Role))
	response, err := server.Client().Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		t.Fatalf("AI SSE: %d", response.StatusCode)
	}
	scanner := bufio.NewScanner(response.Body)
	if !scanner.Scan() || scanner.Text() != "event: status" {
		t.Fatalf("AI SSE event: %q %v", scanner.Text(), scanner.Err())
	}
	if !scanner.Scan() || !strings.HasPrefix(scanner.Text(), "data: ") {
		t.Fatalf("AI SSE data: %q %v", scanner.Text(), scanner.Err())
	}
	var payload map[string]any
	if err := json.Unmarshal([]byte(strings.TrimPrefix(scanner.Text(), "data: ")), &payload); err != nil {
		t.Fatal(err)
	}
	if _, ok := payload["stage"]; !ok {
		t.Fatalf("AI status missing stage: %v", payload)
	}
}
