package controllers

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestSetRefreshTokenCookie_RememberMe(t *testing.T) {
	gin.SetMode(gin.TestMode)

	t.Run("persistent cookie when rememberMe is true", func(t *testing.T) {
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)

		setRefreshTokenCookie(c, "tok-remember", true)

		cookies := rec.Result().Cookies()
		if len(cookies) != 1 {
			t.Fatalf("expected 1 cookie, got %d", len(cookies))
		}
		if cookies[0].Name != "refresh_token" || cookies[0].Value != "tok-remember" {
			t.Fatalf("unexpected cookie: %+v", cookies[0])
		}
		if cookies[0].MaxAge != refreshTokenMaxAge {
			t.Fatalf("expected MaxAge=%d, got %d", refreshTokenMaxAge, cookies[0].MaxAge)
		}
		if !cookies[0].HttpOnly || cookies[0].SameSite != http.SameSiteLaxMode {
			t.Fatalf("expected HttpOnly and SameSite=Lax, got %+v", cookies[0])
		}
	})

	t.Run("session cookie when rememberMe is false", func(t *testing.T) {
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)

		setRefreshTokenCookie(c, "tok-session", false)

		cookies := rec.Result().Cookies()
		if len(cookies) != 1 {
			t.Fatalf("expected 1 cookie, got %d", len(cookies))
		}
		if cookies[0].MaxAge != 0 {
			t.Fatalf("expected session cookie (MaxAge=0), got %d", cookies[0].MaxAge)
		}
	})
}
