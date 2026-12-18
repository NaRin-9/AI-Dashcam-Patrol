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

const accessSecret = "test-secret"

func fullRouter() *gin.Engine {
	gin.SetMode(gin.TestMode)
	return routes.Setup(routes.Dependencies{
		AuthController:          &controllers.AuthController{},
		UserController:          &controllers.UserController{},
		DepartmentController:    &controllers.DepartmentController{},
		RiskReportsController:   &controllers.RiskReportsController{},
		VideoUploadsController:  &controllers.VideoUploadsController{},
		NotificationsController: &controllers.NotificationsController{},
		ReviewsController:       &controllers.ReviewsController{},
		LiveMapController:       &controllers.LiveMapController{},
		JWTSecret:               accessSecret,
		AllowedOrigin:           "http://localhost:5173",
	})
}

func bearer(t *testing.T, role string) string {
	t.Helper()
	signed, err := jwt.NewWithClaims(jwt.SigningMethodHS256, auth.TokenClaims{RoleName: role}).
		SignedString([]byte(accessSecret))
	if err != nil {
		t.Fatal(err)
	}
	return "Bearer " + signed
}

type route struct{ method, path string }

// Every endpoint that sits behind AuthMiddleware.
var authenticatedRoutes = []route{
	{http.MethodPost, "/api/auth/logout"},
	{http.MethodGet, "/api/auth/me"},
	{http.MethodGet, "/api/users/me"},
	{http.MethodPut, "/api/users/me"},
	{http.MethodPut, "/api/users/me/avatar"},
	{http.MethodPut, "/api/users/me/password"},
	{http.MethodGet, "/api/users/me/notification-preferences"},
	{http.MethodPut, "/api/users/me/notification-preferences"},
	{http.MethodGet, "/api/risk-reports"},
	{http.MethodGet, "/api/live-map"},
	{http.MethodGet, "/api/risk-cases"},
	{http.MethodGet, "/api/risk-cases/C-1/resolution-photo"},
	{http.MethodPut, "/api/risk-cases/C-1/status"},
	{http.MethodPut, "/api/risk-cases/C-1/review"},
	{http.MethodGet, "/api/risk-cases/C-1/frame"},
	{http.MethodGet, "/api/notifications"},
	{http.MethodGet, "/api/notifications/stream"},
	{http.MethodGet, "/api/departments"},
	{http.MethodGet, "/api/departments/1"},
	{http.MethodGet, "/api/ai/status"},
	{http.MethodGet, "/api/ai/status/stream"},
	{http.MethodGet, "/api/ai/history"},
	{http.MethodGet, "/api/videos"},
	{http.MethodPost, "/api/videos"},
	{http.MethodPut, "/api/videos/1"},
	{http.MethodGet, "/api/videos/1/playback"},
	{http.MethodDelete, "/api/videos/1"},
	{http.MethodGet, "/api/reviews"},
	{http.MethodGet, "/api/reviews/1/frame"},
	{http.MethodPost, "/api/reviews/1/decision"},
}

// Endpoints restricted to admin + superadmin.
var adminManagementRoutes = []route{
	{http.MethodGet, "/api/users"},
	{http.MethodPost, "/api/users"},
	{http.MethodGet, "/api/users/u-1"},
	{http.MethodPut, "/api/users/u-1"},
	{http.MethodGet, "/api/roles"},
	{http.MethodPut, "/api/users/u-1/role"},
	{http.MethodDelete, "/api/users/u-1"},
	{http.MethodPost, "/api/departments"},
	{http.MethodPut, "/api/departments/1"},
	{http.MethodDelete, "/api/departments/1"},
	{http.MethodGet, "/api/admin/departments"},
	{http.MethodGet, "/api/admin/departments/1"},
	{http.MethodPost, "/api/admin/departments"},
	{http.MethodPut, "/api/admin/departments/1"},
	{http.MethodDelete, "/api/admin/departments/1"},
	{http.MethodGet, "/api/admin/users"},
	{http.MethodPost, "/api/admin/users"},
	{http.MethodGet, "/api/admin/users/u-1"},
	{http.MethodPut, "/api/admin/users/u-1"},
	{http.MethodPut, "/api/admin/users/u-1/role"},
	{http.MethodDelete, "/api/admin/users/u-1"},
}

// Endpoints restricted to admin only (not superadmin).
var adminOnlyRoutes = []route{
	{http.MethodGet, "/api/ai/status"},
	{http.MethodGet, "/api/ai/status/stream"},
	{http.MethodGet, "/api/ai/history"},
	{http.MethodGet, "/api/reviews"},
	{http.MethodGet, "/api/reviews/1/frame"},
	{http.MethodPost, "/api/reviews/1/decision"},
	{http.MethodPut, "/api/risk-cases/C-1/review"},
}

func serve(r http.Handler, method, path, authHeader string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, nil)
	if authHeader != "" {
		req.Header.Set("Authorization", authHeader)
	}
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	return rec
}

func TestProtectedRoutes_RequireToken(t *testing.T) {
	r := fullRouter()
	all := append(append([]route{}, authenticatedRoutes...), adminManagementRoutes...)
	for _, rt := range all {
		t.Run(rt.method+" "+rt.path, func(t *testing.T) {
			if rec := serve(r, rt.method, rt.path, ""); rec.Code != http.StatusUnauthorized {
				t.Fatalf("no token: got %d, want 401", rec.Code)
			}
			if rec := serve(r, rt.method, rt.path, "Bearer invalid"); rec.Code != http.StatusUnauthorized {
				t.Fatalf("invalid token: got %d, want 401", rec.Code)
			}
		})
	}
}

func TestAdminManagementRoutes_ForbiddenForUser(t *testing.T) {
	r := fullRouter()
	token := bearer(t, "user")
	for _, rt := range adminManagementRoutes {
		t.Run(rt.method+" "+rt.path, func(t *testing.T) {
			if rec := serve(r, rt.method, rt.path, token); rec.Code != http.StatusForbidden {
				t.Fatalf("got %d, want 403", rec.Code)
			}
		})
	}
}

func TestAdminOnlyRoutes_ForbiddenForUserAndSuperadmin(t *testing.T) {
	r := fullRouter()
	for _, role := range []string{"user", "superadmin", ""} {
		token := bearer(t, role)
		for _, rt := range adminOnlyRoutes {
			t.Run(role+" "+rt.method+" "+rt.path, func(t *testing.T) {
				if rec := serve(r, rt.method, rt.path, token); rec.Code != http.StatusForbidden {
					t.Fatalf("got %d, want 403", rec.Code)
				}
			})
		}
	}
}

func TestUnknownRole_ForbiddenOnAdminRoutes(t *testing.T) {
	r := fullRouter()
	token := bearer(t, "hacker")
	for _, rt := range append(append([]route{}, adminManagementRoutes...), adminOnlyRoutes...) {
		t.Run(rt.method+" "+rt.path, func(t *testing.T) {
			if rec := serve(r, rt.method, rt.path, token); rec.Code != http.StatusForbidden {
				t.Fatalf("got %d, want 403", rec.Code)
			}
		})
	}
}

func TestPublicRoutes_NoTokenNeeded(t *testing.T) {
	r := fullRouter()
	if rec := serve(r, http.MethodGet, "/api/health", ""); rec.Code != http.StatusOK {
		t.Fatalf("health: got %d, want 200", rec.Code)
	}
	for _, path := range []string{
		"/api/auth/register",
		"/api/auth/login",
		"/api/auth/forgot-password",
		"/api/auth/verify-otp",
		"/api/auth/reset-password",
	} {
		// Empty body fails binding before any service call; the point is it isn't 401.
		if rec := serve(r, http.MethodPost, path, ""); rec.Code == http.StatusUnauthorized || rec.Code == http.StatusForbidden {
			t.Fatalf("%s should be public, got %d", path, rec.Code)
		}
	}
}

func TestPreflight_BypassesAuth(t *testing.T) {
	r := fullRouter()
	req := httptest.NewRequest(http.MethodOptions, "/api/users", nil)
	req.Header.Set("Origin", "http://localhost:5173")
	req.Header.Set("Access-Control-Request-Method", "GET")
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	if rec.Code != http.StatusNoContent {
		t.Fatalf("preflight got %d, want 204", rec.Code)
	}
}
