package routes_test

import (
	"database/sql"
	"os"
	"path/filepath"
	"testing"
	"time"

	"ai-dashcam-patrol/backend/internal/config"
	"ai-dashcam-patrol/backend/internal/controllers"
	"ai-dashcam-patrol/backend/internal/database"
	"ai-dashcam-patrol/backend/internal/entities/auth"
	"ai-dashcam-patrol/backend/internal/routes"
	"ai-dashcam-patrol/backend/internal/services"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	_ "github.com/lib/pq"
)

const (
	testAllowedOrigin = "http://localhost:5173"
)

type testUser struct {
	ID       string
	Username string
	Email    string
	Role     string
}

func openTestDB(t *testing.T) *sql.DB {
	t.Helper()
	dsn := os.Getenv("TEST_DATABASE_DSN")
	if dsn == "" {
		t.Skip("set TEST_DATABASE_DSN to run PostgreSQL integration tests")
	}
	db, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatalf("open test database: %v", err)
	}
	t.Cleanup(func() {
		_ = db.Close()
	})
	if err := db.Ping(); err != nil {
		t.Fatalf("ping test database: %v", err)
	}
	if err := database.Migrate(db); err != nil {
		t.Fatalf("migrate test database: %v", err)
	}
	return db
}

func seedUser(t *testing.T, db *sql.DB, role string) testUser {
	t.Helper()
	suffix := uuid.NewString()
	u := testUser{
		Username: "it_" + role + "_" + suffix,
		Email:    "it_" + role + "_" + suffix + "@example.test",
		Role:     role,
	}
	err := db.QueryRow(
		`INSERT INTO users (username, email, password_hash, role_id)
		 VALUES ($1, $2, 'unused', (SELECT id FROM roles WHERE name = $3))
		 RETURNING id`,
		u.Username, u.Email, role,
	).Scan(&u.ID)
	if err != nil {
		t.Fatalf("seed user (%s): %v", role, err)
	}
	t.Cleanup(func() {
		_, _ = db.Exec(`DELETE FROM detection_reviews WHERE reviewed_by = $1`, u.ID)
		_, _ = db.Exec(
			`DELETE FROM detection_reviews
			 WHERE detection_id IN (
				SELECT d.id FROM detections d
				JOIN video_uploads v ON v.id = d.video_id
				WHERE v.uploaded_by = $1
			 )`, u.ID,
		)
		_, _ = db.Exec(
			`DELETE FROM detections
			 WHERE video_id IN (SELECT id FROM video_uploads WHERE uploaded_by = $1)`, u.ID,
		)
		_, _ = db.Exec(`DELETE FROM video_uploads WHERE uploaded_by = $1`, u.ID)
		_, _ = db.Exec(`DELETE FROM password_reset_otps WHERE user_id = $1`, u.ID)
		_, _ = db.Exec(`DELETE FROM refresh_tokens WHERE user_id = $1`, u.ID)
		_, _ = db.Exec(`UPDATE risk_cases SET status_updated_by = NULL WHERE status_updated_by = $1`, u.ID)
		_, _ = db.Exec(`UPDATE risk_cases SET reviewed_by = NULL WHERE reviewed_by = $1`, u.ID)
		_, _ = db.Exec(`DELETE FROM users WHERE id = $1`, u.ID)
	})
	return u
}

func signBearer(t *testing.T, userID, role string) string {
	t.Helper()
	signed, err := jwt.NewWithClaims(jwt.SigningMethodHS256, auth.TokenClaims{
		UserID:   userID,
		RoleName: role,
	}).SignedString([]byte(accessSecret))
	if err != nil {
		t.Fatalf("sign bearer token: %v", err)
	}
	return "Bearer " + signed
}

func testConfig() *config.Config {
	return &config.Config{
		JWTSecret:        accessSecret,
		JWTAccessExpiry:  15 * time.Minute,
		JWTRefreshExpiry: 24 * time.Hour,
		AllowedOrigin:    testAllowedOrigin,
	}
}

func newTestRouter(t *testing.T, db *sql.DB, uploadDir string, mailer ...services.MailSender) (*gin.Engine, *services.NotificationHub) {
	t.Helper()
	if uploadDir == "" {
		uploadDir = t.TempDir()
	}
	gin.SetMode(gin.TestMode)

	cfg := testConfig()
	authService := services.NewAuthService(db, cfg, mailer...)
	userService := services.NewUserService(db)
	deptService := services.NewDepartmentService(db)
	reviewService := services.NewReviewService(db)
	hub := services.NewNotificationHub()

	router := routes.Setup(routes.Dependencies{
		AuthController:          controllers.NewAuthController(authService, userService),
		UserController:          controllers.NewUserController(userService),
		DepartmentController:    controllers.NewDepartmentController(deptService),
		RiskReportsController:   controllers.NewRiskReportsController(),
		VideoUploadsController:  controllers.NewVideoUploadsController(db, uploadDir, cfg.JWTSecret, hub),
		NotificationsController: controllers.NewNotificationsController(db, hub),
		ReviewsController:       controllers.NewReviewsController(reviewService, db, uploadDir, hub),
		LiveMapController:       controllers.NewLiveMapController(db, filepath.Join(uploadDir, "risk-case-photos"), hub),
		JWTSecret:               cfg.JWTSecret,
		AllowedOrigin:           cfg.AllowedOrigin,
	})
	return router, hub
}
