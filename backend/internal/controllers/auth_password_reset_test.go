package controllers

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestPasswordResetControllers_Validation(t *testing.T) {
	gin.SetMode(gin.TestMode)
	ctrl := NewAuthController(nil, nil)

	r := gin.New()
	r.POST("/api/auth/forgot-password", ctrl.ForgotPassword)
	r.POST("/api/auth/verify-otp", ctrl.VerifyOTP)
	r.POST("/api/auth/reset-password", ctrl.ResetPassword)

	cases := []struct {
		name string
		path string
		body map[string]any
	}{
		{
			name: "forgot-password invalid email",
			path: "/api/auth/forgot-password",
			body: map[string]any{"email": "not-an-email"},
		},
		{
			name: "verify-otp invalid otp length",
			path: "/api/auth/verify-otp",
			body: map[string]any{"email": "user@example.com", "otp": "123"},
		},
		{
			name: "reset-password short password",
			path: "/api/auth/reset-password",
			body: map[string]any{"resetToken": "tok-123", "password": "short"},
		},
		{
			name: "reset-password over 72 bytes",
			path: "/api/auth/reset-password",
			body: map[string]any{"resetToken": "tok-123", "password": strings.Repeat("a", 73)},
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			raw, err := json.Marshal(tc.body)
			if err != nil {
				t.Fatal(err)
			}
			req := httptest.NewRequest(http.MethodPost, tc.path, bytes.NewReader(raw))
			req.Header.Set("Content-Type", "application/json")
			rec := httptest.NewRecorder()
			r.ServeHTTP(rec, req)

			if rec.Code != http.StatusBadRequest {
				t.Fatalf("expected 400, got %d (%s)", rec.Code, rec.Body.String())
			}
		})
	}
}
