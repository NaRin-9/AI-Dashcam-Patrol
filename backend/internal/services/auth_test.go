package services

import (
	"regexp"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"

	"ai-dashcam-patrol/backend/internal/config"
	"ai-dashcam-patrol/backend/internal/entities/auth"
	"ai-dashcam-patrol/backend/internal/entities/user"
)

const testJWTSecret = "unit-test-secret-at-least-32-bytes!!"

func newTestAuthService(access, refresh time.Duration) *AuthService {
	return NewAuthService(nil, &config.Config{
		JWTSecret:        testJWTSecret,
		JWTAccessExpiry:  access,
		JWTRefreshExpiry: refresh,
	})
}

func parseToken(t *testing.T, tokenString, secret string) (*auth.TokenClaims, error) {
	t.Helper()
	claims := &auth.TokenClaims{}
	_, err := jwt.ParseWithClaims(tokenString, claims, func(token *jwt.Token) (any, error) {
		return []byte(secret), nil
	}, jwt.WithValidMethods([]string{jwt.SigningMethodHS256.Alg()}))
	return claims, err
}

func TestGenerateAccessToken_Claims(t *testing.T) {
	svc := newTestAuthService(15*time.Minute, 168*time.Hour)
	u := user.User{ID: "user-1", Username: "alice", RoleID: 2, RoleName: "admin"}

	before := time.Now().Add(-time.Second)
	token, err := svc.GenerateAccessToken(u)
	if err != nil {
		t.Fatal(err)
	}

	claims, err := parseToken(t, token, testJWTSecret)
	if err != nil {
		t.Fatalf("token should verify with the configured secret: %v", err)
	}
	if claims.UserID != u.ID || claims.Username != u.Username || claims.RoleID != u.RoleID || claims.RoleName != u.RoleName {
		t.Fatalf("unexpected claims: %+v", claims)
	}
	if claims.IssuedAt == nil || claims.IssuedAt.Time.Before(before) {
		t.Fatalf("unexpected iat: %v", claims.IssuedAt)
	}
	if claims.ExpiresAt == nil {
		t.Fatal("token must have an expiry")
	}
	if ttl := claims.ExpiresAt.Sub(claims.IssuedAt.Time); ttl != 15*time.Minute {
		t.Fatalf("expected ttl 15m, got %v", ttl)
	}
}

func TestGenerateAccessToken_UsesHS256(t *testing.T) {
	svc := newTestAuthService(time.Minute, time.Hour)
	token, err := svc.GenerateAccessToken(user.User{ID: "x"})
	if err != nil {
		t.Fatal(err)
	}
	parsed, _, err := jwt.NewParser().ParseUnverified(token, &auth.TokenClaims{})
	if err != nil {
		t.Fatal(err)
	}
	if parsed.Method.Alg() != "HS256" {
		t.Fatalf("expected HS256, got %s", parsed.Method.Alg())
	}
}

func TestGenerateAccessToken_RejectedWithWrongSecret(t *testing.T) {
	svc := newTestAuthService(time.Minute, time.Hour)
	token, err := svc.GenerateAccessToken(user.User{ID: "x"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := parseToken(t, token, "some-other-secret-some-other-secret"); err == nil {
		t.Fatal("token must not verify with a different secret")
	}
}

func TestGenerateAccessToken_ExpiredIsRejected(t *testing.T) {
	svc := newTestAuthService(-time.Minute, time.Hour)
	token, err := svc.GenerateAccessToken(user.User{ID: "x"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := parseToken(t, token, testJWTSecret); err == nil {
		t.Fatal("expired token must be rejected")
	}
}

func TestGenerateRefreshToken_UniqueUUID(t *testing.T) {
	svc := newTestAuthService(time.Minute, time.Hour)
	uuidRe := regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`)

	seen := make(map[string]struct{}, 1000)
	for i := 0; i < 1000; i++ {
		tok := svc.GenerateRefreshToken()
		if !uuidRe.MatchString(tok) {
			t.Fatalf("refresh token %q is not a v4 UUID", tok)
		}
		if _, dup := seen[tok]; dup {
			t.Fatalf("duplicate refresh token %q", tok)
		}
		seen[tok] = struct{}{}
	}
}

func TestHashToken(t *testing.T) {
	svc := newTestAuthService(time.Minute, time.Hour)

	// Known SHA-256 vector.
	if got, want := svc.HashToken("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"; got != want {
		t.Fatalf("HashToken(abc) = %s, want %s", got, want)
	}

	raw := svc.GenerateRefreshToken()
	h1, h2 := svc.HashToken(raw), svc.HashToken(raw)
	if h1 != h2 {
		t.Fatal("HashToken must be deterministic")
	}
	if h1 == raw {
		t.Fatal("HashToken must not return the raw token")
	}
	if len(h1) != 64 {
		t.Fatalf("expected 64 hex chars, got %d", len(h1))
	}
	if svc.HashToken(raw+"x") == h1 {
		t.Fatal("different tokens must produce different hashes")
	}
}

func TestRefreshExpiryFor(t *testing.T) {
	cases := []struct {
		name       string
		configured time.Duration
		rememberMe bool
		want       time.Duration
	}{
		{"remember me uses configured expiry", 168 * time.Hour, true, 168 * time.Hour},
		{"session caps at 24h", 168 * time.Hour, false, 24 * time.Hour},
		{"session keeps shorter configured expiry", 2 * time.Hour, false, 2 * time.Hour},
		{"remember me with short expiry", 2 * time.Hour, true, 2 * time.Hour},
		{"exactly 24h", 24 * time.Hour, false, 24 * time.Hour},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			svc := newTestAuthService(time.Minute, tc.configured)
			if got := svc.refreshExpiryFor(tc.rememberMe); got != tc.want {
				t.Fatalf("got %v, want %v", got, tc.want)
			}
		})
	}
}
