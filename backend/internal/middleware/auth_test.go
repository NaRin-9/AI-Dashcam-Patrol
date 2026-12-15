package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"

	"ai-dashcam-patrol/backend/internal/entities/auth"
	"ai-dashcam-patrol/backend/internal/entities/user"
)

const testSecret = "test-secret-at-least-32-bytes-long!!"

func init() {
	gin.SetMode(gin.TestMode)
}

func signToken(t *testing.T, secret string, claims auth.TokenClaims) string {
	t.Helper()
	signed, err := jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString([]byte(secret))
	if err != nil {
		t.Fatal(err)
	}
	return signed
}

func validClaims() auth.TokenClaims {
	return auth.TokenClaims{
		UserID:   "user-123",
		Username: "alice",
		RoleID:   2,
		RoleName: "admin",
		RegisteredClaims: jwt.RegisteredClaims{
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(time.Hour)),
			IssuedAt:  jwt.NewNumericDate(time.Now()),
		},
	}
}

// newAuthRouter returns a router whose /protected handler echoes the current user.
func newAuthRouter() *gin.Engine {
	r := gin.New()
	r.GET("/protected", AuthMiddleware(testSecret), func(c *gin.Context) {
		c.JSON(http.StatusOK, GetCurrentUser(c))
	})
	return r
}

func doRequest(r http.Handler, authHeader string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodGet, "/protected", nil)
	if authHeader != "" {
		req.Header.Set("Authorization", authHeader)
	}
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	return rec
}

func TestAuthMiddleware_RejectsBadRequests(t *testing.T) {
	expired := validClaims()
	expired.ExpiresAt = jwt.NewNumericDate(time.Now().Add(-time.Minute))

	notYetValid := validClaims()
	notYetValid.NotBefore = jwt.NewNumericDate(time.Now().Add(time.Hour))

	noneToken, err := jwt.NewWithClaims(jwt.SigningMethodNone, validClaims()).
		SignedString(jwt.UnsafeAllowNoneSignatureType)
	if err != nil {
		t.Fatal(err)
	}

	valid := signToken(t, testSecret, validClaims())

	cases := []struct {
		name   string
		header string
	}{
		{"missing header", ""},
		{"no scheme", valid},
		{"wrong scheme", "Basic " + valid},
		{"bearer without token", "Bearer"},
		{"garbage token", "Bearer not.a.jwt"},
		{"wrong secret", "Bearer " + signToken(t, "another-secret-another-secret-xx", validClaims())},
		{"expired token", "Bearer " + signToken(t, testSecret, expired)},
		{"not yet valid token", "Bearer " + signToken(t, testSecret, notYetValid)},
		{"alg none token", "Bearer " + noneToken},
		{"tampered token", "Bearer " + valid + "x"},
	}

	r := newAuthRouter()
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			rec := doRequest(r, tc.header)
			if rec.Code != http.StatusUnauthorized {
				t.Fatalf("got %d, want 401: %s", rec.Code, rec.Body.String())
			}
		})
	}
}

func TestAuthMiddleware_AcceptsValidToken(t *testing.T) {
	r := newAuthRouter()
	token := signToken(t, testSecret, validClaims())

	for _, scheme := range []string{"Bearer", "bearer", "BEARER"} {
		t.Run(scheme, func(t *testing.T) {
			rec := doRequest(r, scheme+" "+token)
			if rec.Code != http.StatusOK {
				t.Fatalf("got %d, want 200: %s", rec.Code, rec.Body.String())
			}
		})
	}
}

func TestAuthMiddleware_SetsUserInContext(t *testing.T) {
	var got user.User
	r := gin.New()
	r.GET("/protected", AuthMiddleware(testSecret), func(c *gin.Context) {
		got = GetCurrentUser(c)
		c.Status(http.StatusOK)
	})

	rec := doRequest(r, "Bearer "+signToken(t, testSecret, validClaims()))
	if rec.Code != http.StatusOK {
		t.Fatalf("got %d, want 200", rec.Code)
	}
	if got.ID != "user-123" || got.Username != "alice" || got.RoleID != 2 || got.RoleName != "admin" {
		t.Fatalf("unexpected user in context: %+v", got)
	}
}

func TestAuthMiddleware_AbortsChain(t *testing.T) {
	called := false
	r := gin.New()
	r.GET("/protected", AuthMiddleware(testSecret), func(c *gin.Context) {
		called = true
	})
	doRequest(r, "")
	if called {
		t.Fatal("handler must not run when authentication fails")
	}
}

func TestRequireRole(t *testing.T) {
	cases := []struct {
		name    string
		role    *string
		allowed []string
		want    int
	}{
		{"no role in context", nil, []string{"admin"}, http.StatusUnauthorized},
		{"matching single role", strPtr("admin"), []string{"admin"}, http.StatusOK},
		{"matching one of many", strPtr("superadmin"), []string{"admin", "superadmin"}, http.StatusOK},
		{"non-matching role", strPtr("user"), []string{"admin", "superadmin"}, http.StatusForbidden},
		{"case sensitive", strPtr("Admin"), []string{"admin"}, http.StatusForbidden},
		{"empty role", strPtr(""), []string{"admin"}, http.StatusForbidden},
		{"no roles allowed", strPtr("admin"), nil, http.StatusForbidden},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			called := false
			r := gin.New()
			r.GET("/x", func(c *gin.Context) {
				if tc.role != nil {
					c.Set("roleName", *tc.role)
				}
				c.Next()
			}, RequireRole(tc.allowed...), func(c *gin.Context) {
				called = true
				c.Status(http.StatusOK)
			})

			rec := httptest.NewRecorder()
			r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/x", nil))
			if rec.Code != tc.want {
				t.Fatalf("got %d, want %d", rec.Code, tc.want)
			}
			if called != (tc.want == http.StatusOK) {
				t.Fatalf("handler called=%v, want %v", called, tc.want == http.StatusOK)
			}
		})
	}
}

func TestGetCurrentUser(t *testing.T) {
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Set("userId", "u-1")
	c.Set("username", "bob")
	c.Set("roleId", 3)
	c.Set("roleName", "superadmin")

	got := GetCurrentUser(c)
	want := user.User{ID: "u-1", Username: "bob", RoleID: 3, RoleName: "superadmin"}
	if got.ID != want.ID || got.Username != want.Username || got.RoleID != want.RoleID || got.RoleName != want.RoleName {
		t.Fatalf("got %+v, want %+v", got, want)
	}
}

func TestGetCurrentUser_PanicsWithoutAuth(t *testing.T) {
	// Documents current behaviour: GetCurrentUser must only be used behind AuthMiddleware.
	defer func() {
		if recover() == nil {
			t.Fatal("expected panic when context has no user")
		}
	}()
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	GetCurrentUser(c)
}

func strPtr(s string) *string { return &s }
