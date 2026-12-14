package controllers

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestServeImageFile(t *testing.T) {
	gin.SetMode(gin.TestMode)
	dir := t.TempDir()
	for name, body := range map[string]string{
		"a.JPG":  "jpgdata",
		"b.png":  "pngdata",
		"c.txt":  "bad",
	} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(body), 0600); err != nil {
			t.Fatal(err)
		}
	}

	cases := []struct {
		key      string
		wantCode int
		wantType string
	}{
		{"a.JPG", http.StatusOK, "image/jpeg"},
		{"b.png", http.StatusOK, "image/png"},
		{"c.txt", http.StatusNotFound, "application/json; charset=utf-8"},
		{"missing.jpg", http.StatusNotFound, "application/json; charset=utf-8"},
	}
	for _, tc := range cases {
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		c.Request = httptest.NewRequest(http.MethodGet, "/", nil)
		serveImageFile(c, dir, tc.key, "not found")
		if rec.Code != tc.wantCode {
			t.Fatalf("%s: got %d, want %d", tc.key, rec.Code, tc.wantCode)
		}
		if got := rec.Header().Get("Content-Type"); got != tc.wantType {
			t.Fatalf("%s: Content-Type = %q, want %q", tc.key, got, tc.wantType)
		}
	}
}
