package routes_test

import (
	"bytes"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"

	"ai-dashcam-patrol/backend/internal/controllers"
	"ai-dashcam-patrol/backend/internal/entities/auth"
	"ai-dashcam-patrol/backend/internal/routes"
)

func TestRiskCaseStatusRejectsNonImage(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := routes.Setup(routes.Dependencies{
		AuthController: &controllers.AuthController{}, UserController: &controllers.UserController{},
		LiveMapController: &controllers.LiveMapController{}, JWTSecret: "test-secret",
	})
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, auth.TokenClaims{RoleName: "user"})
	signed, err := token.SignedString([]byte("test-secret"))
	if err != nil {
		t.Fatal(err)
	}
	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	writer.WriteField("status", "resolved")
	file, err := writer.CreateFormFile("photo", "not-image.jpg")
	if err != nil {
		t.Fatal(err)
	}
	file.Write([]byte("not an image"))
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}
	request := httptest.NewRequest(http.MethodPut, "/api/risk-cases/CASE-1/status", &body)
	request.Header.Set("Authorization", "Bearer "+signed)
	request.Header.Set("Content-Type", writer.FormDataContentType())
	response := httptest.NewRecorder()
	r.ServeHTTP(response, request)
	if response.Code != http.StatusUnsupportedMediaType {
		t.Fatalf("got status %d, want %d: %s", response.Code, http.StatusUnsupportedMediaType, response.Body.String())
	}
}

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

func TestRiskCaseStatusRoute_UserOnly(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := routes.Setup(routes.Dependencies{
		AuthController:    &controllers.AuthController{},
		UserController:    &controllers.UserController{},
		LiveMapController: &controllers.LiveMapController{},
		JWTSecret:         "test-secret",
	})
	for _, tc := range []struct {
		role string
		want int
	}{
		{"user", http.StatusBadRequest},
		{"admin", http.StatusForbidden},
		{"superadmin", http.StatusForbidden},
	} {
		t.Run(tc.role, func(t *testing.T) {
			token := jwt.NewWithClaims(jwt.SigningMethodHS256, auth.TokenClaims{RoleName: tc.role})
			signed, err := token.SignedString([]byte("test-secret"))
			if err != nil {
				t.Fatal(err)
			}
			request := httptest.NewRequest(http.MethodPut, "/api/risk-cases/CASE-1/status", strings.NewReader(`{"status":"resolved"}`))
			request.Header.Set("Authorization", "Bearer "+signed)
			request.Header.Set("Content-Type", "application/json")
			response := httptest.NewRecorder()
			r.ServeHTTP(response, request)
			if response.Code != tc.want {
				t.Fatalf("got status %d, want %d", response.Code, tc.want)
			}
		})
	}
}

func TestCaseReviewRoute_AdminOnly(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := routes.Setup(routes.Dependencies{
		AuthController: &controllers.AuthController{}, UserController: &controllers.UserController{},
		LiveMapController: &controllers.LiveMapController{}, JWTSecret: "test-secret",
	})
	for _, tc := range []struct {
		role string
		want int
	}{
		{"admin", http.StatusBadRequest},
		{"user", http.StatusForbidden},
		{"superadmin", http.StatusForbidden},
	} {
		t.Run(tc.role, func(t *testing.T) {
			token := jwt.NewWithClaims(jwt.SigningMethodHS256, auth.TokenClaims{RoleName: tc.role})
			signed, err := token.SignedString([]byte("test-secret"))
			if err != nil {
				t.Fatal(err)
			}
			request := httptest.NewRequest(http.MethodPut, "/api/risk-cases/CASE-1/review", strings.NewReader(`{"decision":"rework"}`))
			request.Header.Set("Authorization", "Bearer "+signed)
			request.Header.Set("Content-Type", "application/json")
			response := httptest.NewRecorder()
			r.ServeHTTP(response, request)
			if response.Code != tc.want {
				t.Fatalf("got status %d, want %d", response.Code, tc.want)
			}
		})
	}
}

func TestReviewsRoutes_AdminOnly(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := routes.Setup(routes.Dependencies{
		AuthController:         &controllers.AuthController{},
		UserController:         &controllers.UserController{},
		RiskReportsController:  &controllers.RiskReportsController{},
		ReviewsController:      &controllers.ReviewsController{},
		VideoUploadsController: &controllers.VideoUploadsController{},
		JWTSecret:              "test-secret",
	})

	for _, tc := range []struct {
		role, method, path string
		want               int
	}{
		{"admin", http.MethodGet, "/api/reviews/invalid/frame", http.StatusBadRequest},
		{"user", http.MethodGet, "/api/ai/status", http.StatusForbidden},
		{"user", http.MethodGet, "/api/ai/status/stream", http.StatusForbidden},
		{"user", http.MethodGet, "/api/ai/history", http.StatusForbidden},
		{"superadmin", http.MethodGet, "/api/ai/status/stream", http.StatusForbidden},
		{"superadmin", http.MethodGet, "/api/ai/history", http.StatusForbidden},
		{"superadmin", http.MethodGet, "/api/ai/status", http.StatusForbidden},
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
