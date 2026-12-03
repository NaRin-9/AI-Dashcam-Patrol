package routes_test

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"

	"ai-dashcam-patrol/backend/internal/controllers"
	"ai-dashcam-patrol/backend/internal/entities/auth"
	"ai-dashcam-patrol/backend/internal/routes"
)

func TestSetup_NoDuplicateRoutesPanic(t *testing.T) {
	gin.SetMode(gin.TestMode)

	deps := routes.Dependencies{
		AuthController:         &controllers.AuthController{},
		UserController:         &controllers.UserController{},
		DepartmentController:   &controllers.DepartmentController{},
		RiskReportsController:  &controllers.RiskReportsController{},
		VideoUploadsController: &controllers.VideoUploadsController{},
		JWTSecret:              "test-secret",
		AllowedOrigin:          "http://localhost:5173",
	}

	defer func() {
		if r := recover(); r != nil {
			t.Fatalf("routes.Setup panicked: %v", r)
		}
	}()

	r := routes.Setup(deps)
	if r == nil {
		t.Fatal("expected non-nil router")
	}
}

func TestReviewsRoutes_AdminOnly(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := routes.Setup(routes.Dependencies{
		AuthController:        &controllers.AuthController{},
		UserController:        &controllers.UserController{},
		RiskReportsController: &controllers.RiskReportsController{},
		ReviewsController:     &controllers.ReviewsController{},
		JWTSecret:             "test-secret",
	})

	for _, tc := range []struct {
		role, method, path string
		want               int
	}{
		{"admin", http.MethodGet, "/api/reviews/invalid/frame", http.StatusBadRequest},
		{"admin", http.MethodPost, "/api/reviews/invalid/decision", http.StatusBadRequest},
		{"superadmin", http.MethodGet, "/api/reviews", http.StatusForbidden},
		{"superadmin", http.MethodGet, "/api/reviews/invalid/frame", http.StatusForbidden},
		{"superadmin", http.MethodPost, "/api/reviews/invalid/decision", http.StatusForbidden},
		{"user", http.MethodPost, "/api/reviews/invalid/decision", http.StatusForbidden},
	} {
		t.Run(tc.role+" "+tc.method+" "+tc.path, func(t *testing.T) {
			token := jwt.NewWithClaims(jwt.SigningMethodHS256, auth.TokenClaims{RoleName: tc.role})
			signed, err := token.SignedString([]byte("test-secret"))
			if err != nil {
				t.Fatal(err)
			}
			request := httptest.NewRequest(tc.method, tc.path, nil)
			request.Header.Set("Authorization", "Bearer "+signed)
			response := httptest.NewRecorder()
			r.ServeHTTP(response, request)
			if response.Code != tc.want {
				t.Fatalf("got status %d, want %d", response.Code, tc.want)
			}
		})
	}
}
