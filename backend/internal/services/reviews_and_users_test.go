package services_test

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"sync"
	"testing"

	"ai-dashcam-patrol/backend/internal/database"
	"ai-dashcam-patrol/backend/internal/entities/user"
	"ai-dashcam-patrol/backend/internal/services"

	"github.com/google/uuid"
	_ "github.com/lib/pq"
)

func openServiceTestDB(t *testing.T) *sql.DB {
	t.Helper()
	dsn := database.LockedTestDatabaseDSN(t)
	db, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatalf("open test db: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	if err := db.Ping(); err != nil {
		t.Fatalf("ping test db: %v", err)
	}
	if err := database.Migrate(db); err != nil {
		t.Fatalf("migrate test db: %v", err)
	}
	return db
}

func seedServiceTestUser(t *testing.T, db *sql.DB, role string) user.User {
	t.Helper()
	suffix := uuid.NewString()
	u := user.User{
		Username: "svc_" + role + "_" + suffix,
		Email:    "svc_" + role + "_" + suffix + "@example.test",
		RoleName: role,
		IsActive: true,
	}
	err := db.QueryRow(
		`INSERT INTO users (username, email, password_hash, role_id, is_active)
		 VALUES ($1, $2, 'unused', (SELECT id FROM roles WHERE name = $3), true)
		 RETURNING id, role_id`,
		u.Username, u.Email, role,
	).Scan(&u.ID, &u.RoleID)
	if err != nil {
		t.Fatalf("seed user (%s): %v", role, err)
	}
	t.Cleanup(func() {
		_, _ = db.Exec(`DELETE FROM detection_reviews WHERE reviewed_by = $1`, u.ID)
		_, _ = db.Exec(`DELETE FROM detections WHERE video_id IN (SELECT id FROM video_uploads WHERE uploaded_by = $1)`, u.ID)
		_, _ = db.Exec(`DELETE FROM video_uploads WHERE uploaded_by = $1`, u.ID)
		_, _ = db.Exec(`DELETE FROM refresh_tokens WHERE user_id = $1`, u.ID)
		_, _ = db.Exec(`DELETE FROM users WHERE id = $1`, u.ID)
	})
	return u
}

func TestReviewService_DecideConcurrentAdminsOnlyCreatesOneRiskCase(t *testing.T) {
	db := openServiceTestDB(t)
	reviewSvc := services.NewReviewService(db)

	uploader := seedServiceTestUser(t, db, "user")
	adminA := seedServiceTestUser(t, db, "admin")
	adminB := seedServiceTestUser(t, db, "admin")

	var videoID string
	if err := db.QueryRow(
		`INSERT INTO video_uploads (uploaded_by, original_name, storage_key, size_bytes, status)
		 VALUES ($1, 'race.mp4', $2, 64, 'processed') RETURNING id`,
		uploader.ID, "race-"+uuid.NewString()+".mp4",
	).Scan(&videoID); err != nil {
		t.Fatalf("seed video: %v", err)
	}

	var detectionID int64
	if err := db.QueryRow(
		`INSERT INTO detections (video_id, frame_offset_ms, risk_level, confidence, camera_latitude, camera_longitude)
		 VALUES ($1, 1500, 'near', 0.95, 13.7563, 100.5018) RETURNING id`,
		videoID,
	).Scan(&detectionID); err != nil {
		t.Fatalf("seed detection: %v", err)
	}
	caseCode := fmt.Sprintf("RISK-%d", detectionID)
	t.Cleanup(func() {
		_, _ = db.Exec(`DELETE FROM detection_reviews WHERE detection_id = $1`, detectionID)
		_, _ = db.Exec(`DELETE FROM detections WHERE id = $1`, detectionID)
		_, _ = db.Exec(`DELETE FROM risk_cases WHERE case_code = $1`, caseCode)
	})

	start := make(chan struct{})
	errs := make(chan error, 2)
	var wg sync.WaitGroup
	for _, reviewer := range []string{adminA.ID, adminB.ID} {
		wg.Add(1)
		go func(reviewerID string) {
			defer wg.Done()
			<-start
			errs <- reviewSvc.Decide(context.Background(), detectionID, reviewerID, services.ReviewDecision{
				Decision:  "confirmed",
				RiskLevel: "touching",
				Note:      "concurrent decision",
			})
		}(reviewer)
	}
	close(start)
	wg.Wait()
	close(errs)

	var okCount, conflictCount int
	for err := range errs {
		switch {
		case err == nil:
			okCount++
		case errors.Is(err, services.ErrReviewAlreadyDecided):
			conflictCount++
		default:
			t.Fatalf("unexpected concurrent Decide error: %v", err)
		}
	}
	if okCount != 1 || conflictCount != 1 {
		t.Fatalf("expected 1 success and 1 ErrReviewAlreadyDecided, got ok=%d conflict=%d", okCount, conflictCount)
	}

	var caseCount, reviewCount int
	if err := db.QueryRow(`SELECT COUNT(*) FROM risk_cases WHERE case_code = $1`, caseCode).Scan(&caseCount); err != nil || caseCount != 1 {
		t.Fatalf("expected exactly 1 risk_case, got %d (err=%v)", caseCount, err)
	}
	if err := db.QueryRow(`SELECT COUNT(*) FROM detection_reviews WHERE detection_id = $1`, detectionID).Scan(&reviewCount); err != nil || reviewCount != 1 {
		t.Fatalf("expected exactly 1 detection_review, got %d (err=%v)", reviewCount, err)
	}
}

func TestReviewService_DecideValidationErrors(t *testing.T) {
	db := openServiceTestDB(t)
	reviewSvc := services.NewReviewService(db)
	uploader := seedServiceTestUser(t, db, "user")
	admin := seedServiceTestUser(t, db, "admin")

	var videoID string
	if err := db.QueryRow(
		`INSERT INTO video_uploads (uploaded_by, original_name, storage_key, size_bytes, status)
		 VALUES ($1, 'validation.mp4', $2, 64, 'processed') RETURNING id`,
		uploader.ID, "val-"+uuid.NewString()+".mp4",
	).Scan(&videoID); err != nil {
		t.Fatalf("seed video: %v", err)
	}

	var noCoordsDetID int64
	if err := db.QueryRow(
		`INSERT INTO detections (video_id, frame_offset_ms, risk_level, confidence)
		 VALUES ($1, 1000, 'near', 0.85) RETURNING id`,
		videoID,
	).Scan(&noCoordsDetID); err != nil {
		t.Fatalf("seed detection without coords: %v", err)
	}
	t.Cleanup(func() {
		_, _ = db.Exec(`DELETE FROM detection_reviews WHERE detection_id = $1`, noCoordsDetID)
		_, _ = db.Exec(`DELETE FROM detections WHERE id = $1`, noCoordsDetID)
		_, _ = db.Exec(`DELETE FROM risk_cases WHERE case_code = $1`, fmt.Sprintf("RISK-%d", noCoordsDetID))
	})

	// Missing coordinates when camera coords are NULL and reviewer didn't provide override.
	if err := reviewSvc.Decide(context.Background(), noCoordsDetID, admin.ID, services.ReviewDecision{
		Decision: "confirmed",
	}); !errors.Is(err, services.ErrReviewMissingCoords) {
		t.Fatalf("expected ErrReviewMissingCoords, got %v", err)
	}

	// Out-of-range coordinates.
	badLat, okLng := 95.0, 100.5
	if err := reviewSvc.Decide(context.Background(), noCoordsDetID, admin.ID, services.ReviewDecision{
		Decision:  "confirmed",
		Latitude:  &badLat,
		Longitude: &okLng,
	}); !errors.Is(err, services.ErrReviewInvalidCoords) {
		t.Fatalf("expected ErrReviewInvalidCoords for lat=95, got %v", err)
	}

	// Partial coordinates (only latitude provided).
	okLat := 13.75
	if err := reviewSvc.Decide(context.Background(), noCoordsDetID, admin.ID, services.ReviewDecision{
		Decision: "confirmed",
		Latitude: &okLat,
	}); !errors.Is(err, services.ErrReviewInvalidCoords) {
		t.Fatalf("expected ErrReviewInvalidCoords for missing longitude, got %v", err)
	}

	// Invalid risk level.
	if err := reviewSvc.Decide(context.Background(), noCoordsDetID, admin.ID, services.ReviewDecision{
		Decision:  "confirmed",
		Latitude:  &okLat,
		Longitude: &okLng,
		RiskLevel: "critical",
	}); !errors.Is(err, services.ErrReviewInvalidLevel) {
		t.Fatalf("expected ErrReviewInvalidLevel, got %v", err)
	}

	// Non-existent detection ID.
	if err := reviewSvc.Decide(context.Background(), -999999, admin.ID, services.ReviewDecision{
		Decision: "rejected",
	}); !errors.Is(err, services.ErrReviewDetectionNotFound) {
		t.Fatalf("expected ErrReviewDetectionNotFound, got %v", err)
	}
}

func TestUserService_SuperadminPrivilegeAndLastSuperadminProtection(t *testing.T) {
	db := openServiceTestDB(t)
	db.SetMaxOpenConns(1)

	schema := "usr_svc_" + strings.ReplaceAll(uuid.NewString()[:8], "-", "")
	if _, err := db.Exec(`CREATE SCHEMA ` + schema); err != nil {
		t.Fatalf("create isolated schema: %v", err)
	}
	defer db.Exec(`DROP SCHEMA ` + schema + ` CASCADE`)
	if _, err := db.Exec(`SET search_path TO ` + schema); err != nil {
		t.Fatalf("set search_path: %v", err)
	}
	if err := database.Migrate(db); err != nil {
		t.Fatalf("migrate isolated schema: %v", err)
	}

	userSvc := services.NewUserService(db)
	admin := seedServiceTestUser(t, db, "admin")
	onlySuper := seedServiceTestUser(t, db, "superadmin")

	var adminRoleID, superRoleID int
	if err := db.QueryRow(`SELECT id FROM roles WHERE name = 'admin'`).Scan(&adminRoleID); err != nil {
		t.Fatal(err)
	}
	if err := db.QueryRow(`SELECT id FROM roles WHERE name = 'superadmin'`).Scan(&superRoleID); err != nil {
		t.Fatal(err)
	}

	// Admin cannot create a superadmin, modify a superadmin, promote anyone to superadmin, or delete a superadmin.
	if _, err := userSvc.AdminCreateUser(context.Background(), admin, user.AdminCreateUserRequest{
		Username: "escalate_attempt",
		Email:    "escalate@example.test",
		Password: "ValidPassword123!",
		RoleID:   superRoleID,
	}); !errors.Is(err, services.ErrSuperadminRequired) {
		t.Fatalf("expected ErrSuperadminRequired on AdminCreateUser, got %v", err)
	}

	if _, err := userSvc.AdminChangeRole(context.Background(), admin, admin.ID, user.AdminChangeRoleRequest{
		RoleID: superRoleID,
	}); !errors.Is(err, services.ErrSuperadminRequired) {
		t.Fatalf("expected ErrSuperadminRequired on self-promotion to superadmin, got %v", err)
	}

	if err := userSvc.AdminDeleteUser(context.Background(), admin, onlySuper.ID); !errors.Is(err, services.ErrSuperadminRequired) {
		t.Fatalf("expected ErrSuperadminRequired when admin deletes superadmin, got %v", err)
	}

	// Last active superadmin cannot be demoted, deactivated via update, or deleted even by superadmin.
	if _, err := userSvc.AdminChangeRole(context.Background(), onlySuper, onlySuper.ID, user.AdminChangeRoleRequest{
		RoleID: adminRoleID,
	}); !errors.Is(err, services.ErrLastSuperadmin) {
		t.Fatalf("expected ErrLastSuperadmin on demoting sole superadmin, got %v", err)
	}

	inactive := false
	if _, err := userSvc.AdminUpdateUser(context.Background(), onlySuper, onlySuper.ID, user.UpdateUserRequest{
		IsActive: &inactive,
	}); !errors.Is(err, services.ErrLastSuperadmin) {
		t.Fatalf("expected ErrLastSuperadmin on deactivating sole superadmin via AdminUpdateUser, got %v", err)
	}

	if err := userSvc.AdminDeleteUser(context.Background(), onlySuper, onlySuper.ID); !errors.Is(err, services.ErrLastSuperadmin) {
		t.Fatalf("expected ErrLastSuperadmin on deleting sole superadmin, got %v", err)
	}
}
