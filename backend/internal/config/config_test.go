package config

import (
	"strings"
	"testing"
	"time"
)

const validSecret = "0123456789abcdef0123456789abcdef" // exactly 32 bytes

var allKeys = []string{
	"JWT_SECRET", "JWT_ACCESS_EXPIRY", "JWT_REFRESH_EXPIRY",
	"DB_HOST", "DB_PORT", "DB_USER", "DB_PASSWORD", "DB_NAME", "DB_SSLMODE",
	"PORT", "ALLOWED_ORIGIN",
}

// clearEnv blanks every config variable for the test; t.Setenv restores them afterwards.
func clearEnv(t *testing.T) {
	t.Helper()
	for _, k := range allKeys {
		t.Setenv(k, "")
	}
}

func TestLoad_Defaults(t *testing.T) {
	clearEnv(t)
	t.Setenv("JWT_SECRET", validSecret)

	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}

	checks := map[string][2]string{
		"DBHost":        {cfg.DBHost, "localhost"},
		"DBPort":        {cfg.DBPort, "5432"},
		"DBUser":        {cfg.DBUser, "postgres"},
		"DBPassword":    {cfg.DBPassword, ""},
		"DBName":        {cfg.DBName, "dashcam_patrol"},
		"DBSSLMode":     {cfg.DBSSLMode, "disable"},
		"Port":          {cfg.Port, "8000"},
		"AllowedOrigin": {cfg.AllowedOrigin, "http://localhost:5173"},
		"JWTSecret":     {cfg.JWTSecret, validSecret},
	}
	for name, c := range checks {
		if c[0] != c[1] {
			t.Errorf("%s = %q, want %q", name, c[0], c[1])
		}
	}
	if cfg.JWTAccessExpiry != 15*time.Minute {
		t.Errorf("JWTAccessExpiry = %v, want 15m", cfg.JWTAccessExpiry)
	}
	if cfg.JWTRefreshExpiry != 168*time.Hour {
		t.Errorf("JWTRefreshExpiry = %v, want 168h", cfg.JWTRefreshExpiry)
	}
}

func TestLoad_EnvOverrides(t *testing.T) {
	clearEnv(t)
	env := map[string]string{
		"JWT_SECRET":         validSecret + "-longer",
		"JWT_ACCESS_EXPIRY":  "5m",
		"JWT_REFRESH_EXPIRY": "48h",
		"DB_HOST":            "db",
		"DB_PORT":            "6543",
		"DB_USER":            "patrol",
		"DB_PASSWORD":        "s3cret",
		"DB_NAME":            "patrol_test",
		"DB_SSLMODE":         "require",
		"PORT":               "9000",
		"ALLOWED_ORIGIN":     "https://example.com",
	}
	for k, v := range env {
		t.Setenv(k, v)
	}

	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.DBHost != "db" || cfg.DBPort != "6543" || cfg.DBUser != "patrol" || cfg.DBPassword != "s3cret" ||
		cfg.DBName != "patrol_test" || cfg.DBSSLMode != "require" || cfg.Port != "9000" ||
		cfg.AllowedOrigin != "https://example.com" || cfg.JWTSecret != env["JWT_SECRET"] {
		t.Fatalf("env overrides not applied: %+v", cfg)
	}
	if cfg.JWTAccessExpiry != 5*time.Minute || cfg.JWTRefreshExpiry != 48*time.Hour {
		t.Fatalf("unexpected expiries: %v / %v", cfg.JWTAccessExpiry, cfg.JWTRefreshExpiry)
	}
}

func TestLoad_Errors(t *testing.T) {
	cases := []struct {
		name    string
		env     map[string]string
		wantErr string
	}{
		{"missing secret", map[string]string{}, "JWT_SECRET"},
		{"short secret (31 bytes)", map[string]string{"JWT_SECRET": validSecret[:31]}, "JWT_SECRET"},
		{"invalid access expiry", map[string]string{"JWT_SECRET": validSecret, "JWT_ACCESS_EXPIRY": "15minutes"}, "JWT_ACCESS_EXPIRY"},
		{"invalid refresh expiry", map[string]string{"JWT_SECRET": validSecret, "JWT_REFRESH_EXPIRY": "7d"}, "JWT_REFRESH_EXPIRY"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			clearEnv(t)
			for k, v := range tc.env {
				t.Setenv(k, v)
			}
			cfg, err := Load()
			if err == nil {
				t.Fatalf("expected error, got config %+v", cfg)
			}
			if !strings.Contains(err.Error(), tc.wantErr) {
				t.Fatalf("error %q should mention %s", err, tc.wantErr)
			}
		})
	}
}

func TestGetenv(t *testing.T) {
	t.Setenv("CONFIG_TEST_KEY", "")
	if got := getenv("CONFIG_TEST_KEY", "fallback"); got != "fallback" {
		t.Fatalf("empty var should use fallback, got %q", got)
	}
	t.Setenv("CONFIG_TEST_KEY", "value")
	if got := getenv("CONFIG_TEST_KEY", "fallback"); got != "value" {
		t.Fatalf("got %q, want value", got)
	}
}
