package routes_test

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"

	"ai-dashcam-patrol/backend/internal/routes"
)

func TestWithFrontend_RequiresRegularIndexHTML(t *testing.T) {
	api := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	})

	if _, err := routes.WithFrontend(api, fstest.MapFS{}); err == nil {
		t.Fatal("expected error when index.html is missing")
	}

	dirFS := fstest.MapFS{
		"index.html/nested.txt": &fstest.MapFile{Data: []byte("not regular")},
	}
	if _, err := routes.WithFrontend(api, dirFS); err == nil {
		t.Fatal("expected error when index.html is a directory")
	}
}

func TestWithFrontend_RoutingAndAPIFallback(t *testing.T) {
	files := fstest.MapFS{
		"index.html":        &fstest.MapFile{Data: []byte("<!doctype html><html><body>SPA</body></html>")},
		"assets/app.js":     &fstest.MapFile{Data: []byte("console.log('bundle');")},
		"favicon.ico":       &fstest.MapFile{Data: []byte("icon-bytes")},
	}

	r := fullRouter()
	handler, err := routes.WithFrontend(r, files)
	if err != nil {
		t.Fatalf("WithFrontend: %v", err)
	}

	serveReq := func(method, path string) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(method, path, nil)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		return rec
	}

	t.Run("unknown /api/* delegates to API router and never serves SPA HTML", func(t *testing.T) {
		rec := serveReq(http.MethodGet, "/api/unknown-endpoint")
		if rec.Code != http.StatusNotFound {
			t.Fatalf("got %d, want 404", rec.Code)
		}
		if strings.Contains(rec.Body.String(), "SPA") {
			t.Fatalf("API 404 must not fall back to index.html, body=%q", rec.Body.String())
		}
	})

	t.Run("real /api/health delegates to API router", func(t *testing.T) {
		rec := serveReq(http.MethodGet, "/api/health")
		if rec.Code != http.StatusOK {
			t.Fatalf("got %d, want 200: %s", rec.Code, rec.Body.String())
		}
	})

	t.Run("SPA routes serve index.html with Cache-Control no-cache", func(t *testing.T) {
		for _, p := range []string{"/", "/live-map", "/risk-cases", "/superadmin/users"} {
			rec := serveReq(http.MethodGet, p)
			if rec.Code != http.StatusOK {
				t.Fatalf("GET %s: got %d, want 200", p, rec.Code)
			}
			if !strings.Contains(rec.Body.String(), "SPA") {
				t.Fatalf("GET %s: expected SPA index.html, got %q", p, rec.Body.String())
			}
			if got := rec.Header().Get("Cache-Control"); got != "no-cache" {
				t.Fatalf("GET %s: expected Cache-Control no-cache, got %q", p, got)
			}
		}
	})

	t.Run("HEAD on SPA route succeeds", func(t *testing.T) {
		rec := serveReq(http.MethodHead, "/dashboard")
		if rec.Code != http.StatusOK {
			t.Fatalf("HEAD /dashboard: got %d, want 200", rec.Code)
		}
	})

	t.Run("existing static asset is served directly", func(t *testing.T) {
		rec := serveReq(http.MethodGet, "/assets/app.js")
		if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "bundle") {
			t.Fatalf("GET /assets/app.js: code=%d body=%q", rec.Code, rec.Body.String())
		}
	})

	t.Run("missing asset or file extension returns 404 instead of index.html", func(t *testing.T) {
		for _, p := range []string{"/assets", "/assets/missing.js", "/missing.png"} {
			rec := serveReq(http.MethodGet, p)
			if rec.Code != http.StatusNotFound {
				t.Fatalf("GET %s: got %d, want 404", p, rec.Code)
			}
			if strings.Contains(rec.Body.String(), "SPA") {
				t.Fatalf("GET %s: must not serve SPA HTML", p)
			}
		}
	})

	t.Run("non-GET/HEAD methods on frontend routes return 405", func(t *testing.T) {
		for _, m := range []string{http.MethodPost, http.MethodPut, http.MethodDelete} {
			rec := serveReq(m, "/live-map")
			if rec.Code != http.StatusMethodNotAllowed {
				t.Fatalf("%s /live-map: got %d, want 405", m, rec.Code)
			}
			if allow := rec.Header().Get("Allow"); allow != "GET, HEAD" {
				t.Fatalf("%s /live-map: Allow=%q, want 'GET, HEAD'", m, allow)
			}
		}
	})
}
