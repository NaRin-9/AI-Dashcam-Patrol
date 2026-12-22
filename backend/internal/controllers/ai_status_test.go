package controllers

import (
	"context"
	"database/sql"
	"encoding/json"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	"ai-dashcam-patrol/backend/internal/database"
	"github.com/gin-gonic/gin"
)

type cancelOnFlush struct {
	gin.ResponseWriter
	cancel context.CancelFunc
}

func (w cancelOnFlush) Flush() {
	w.ResponseWriter.Flush()
	w.cancel()
}

func TestAIStatusReads(t *testing.T) {
	dsn := database.LockedTestDatabaseDSN(t)
	db, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if err := database.Migrate(db); err != nil {
		t.Fatal(err)
	}
	db.SetMaxOpenConns(1)
	_, err = db.Exec(`CREATE TEMP TABLE video_uploads (LIKE public.video_uploads INCLUDING DEFAULTS);
 INSERT INTO video_uploads(original_name,storage_key,size_bytes,status,processed_at)
 SELECT 'same.mp4',i::text,100,'processed',now() FROM generate_series(1,1000) i`)
	if err != nil {
		t.Fatal(err)
	}
	ctrl := NewVideoUploadsController(db, t.TempDir(), "", nil)
	get := func(path string, handler gin.HandlerFunc) []byte {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Request = httptest.NewRequest("GET", path, nil)
		c.Set("roleName", "admin")
		c.Set("userId", "admin")
		c.Set("username", "admin")
		c.Set("roleId", 1)
		start := time.Now()
		handler(c)
		if w.Code != 200 {
			t.Fatal(w.Body.String())
		}
		t.Log(path, w.Body.Len(), "bytes", time.Since(start))
		return w.Body.Bytes()
	}
	get("/videos", ctrl.ListVisible)
	var first, second struct {
		Total, PageSize int
		Videos          []struct{ ID, Status string }
	}
	if err := json.Unmarshal(get("/ai/history?page=1", ctrl.AIHistory), &first); err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(get("/ai/history?page=2", ctrl.AIHistory), &second); err != nil {
		t.Fatal(err)
	}
	if first.Total != 1000 || first.PageSize != 20 || len(first.Videos) != 20 || len(second.Videos) != 20 || first.Videos[19].ID <= second.Videos[0].ID {
		t.Fatal("unexpected page size, total or order for tied timestamps")
	}
	_, err = db.Exec(`INSERT INTO video_uploads(original_name,storage_key,size_bytes,status,failed_at,deleted_at)
 VALUES ('same.mp4','failed',100,'failed',now()+interval '1 second',NULL),
 ('same.mp4','queued',100,'queued',NULL,NULL),
 ('same.mp4','deleted',100,'failed',now(),now())`)
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(get("/ai/history", ctrl.AIHistory), &first); err != nil {
		t.Fatal(err)
	}
	if first.Total != 1001 || first.Videos[0].Status != "failed" {
		t.Fatal("wrong latest video or total")
	}
	// Closing every idle connection gives one counted close per database read.
	db.SetMaxIdleConns(0)
	for _, tabs := range []int{1, 10} {
		ctrl := NewVideoUploadsController(db, t.TempDir(), "", nil)
		before := db.Stats().MaxIdleClosed
		var group sync.WaitGroup
		for range tabs {
			group.Go(func() {
				w := httptest.NewRecorder()
				c, _ := gin.CreateTestContext(w)
				// Flush ends the stream. Allow time for a cold PostgreSQL connection under -race.
				ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
				defer cancel()
				c.Request = httptest.NewRequestWithContext(ctx, "GET", "/ai/status/stream", nil)
				c.Writer = cancelOnFlush{c.Writer, cancel}
				ctrl.StreamAIStatus(c)
				if w.Body.Len() == 0 {
					t.Errorf("empty status stream: context=%v errors=%v", ctx.Err(), c.Errors)
				}
			})
		}
		group.Wait()
		reads := db.Stats().MaxIdleClosed - before
		t.Log(tabs, "streams", reads, "reads")
		if reads != 1 {
			t.Errorf("want one shared read, got %d", reads)
		}
	}
}
