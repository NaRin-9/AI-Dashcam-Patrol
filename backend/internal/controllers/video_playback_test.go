package controllers

import (
	"bytes"
	"encoding/base64"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
)

func TestServeVideo_RejectsInvalidOrTamperedPlaybackTokens(t *testing.T) {
	gin.SetMode(gin.TestMode)
	const secret = "playback-unit-secret"
	ctrl := &VideoUploadsController{
		dir:         t.TempDir(),
		playbackKey: []byte(secret),
	}
	router := gin.New()
	router.GET("/api/videos/:id/content", ctrl.ServeVideo)

	videoA := uuid.NewString()
	videoB := uuid.NewString()
	userID := uuid.NewString()

	signClaims := func(key string, method jwt.SigningMethod, claims jwt.RegisteredClaims) string {
		t.Helper()
		tok, err := jwt.NewWithClaims(method, claims).SignedString([]byte(key))
		if err != nil {
			t.Fatalf("sign token: %v", err)
		}
		return tok
	}

	validForA := signClaims(secret, jwt.SigningMethodHS256, jwt.RegisteredClaims{
		ID:        videoA,
		Subject:   userID,
		Audience:  jwt.ClaimStrings{playbackAudience},
		ExpiresAt: jwt.NewNumericDate(time.Now().Add(10 * time.Minute)),
	})
	expiredForA := signClaims(secret, jwt.SigningMethodHS256, jwt.RegisteredClaims{
		ID:        videoA,
		Subject:   userID,
		Audience:  jwt.ClaimStrings{playbackAudience},
		ExpiresAt: jwt.NewNumericDate(time.Now().Add(-1 * time.Minute)),
	})
	wrongAudience := signClaims(secret, jwt.SigningMethodHS256, jwt.RegisteredClaims{
		ID:        videoA,
		Subject:   userID,
		Audience:  jwt.ClaimStrings{"access-token"},
		ExpiresAt: jwt.NewNumericDate(time.Now().Add(10 * time.Minute)),
	})
	missingSubject := signClaims(secret, jwt.SigningMethodHS256, jwt.RegisteredClaims{
		ID:        videoA,
		Subject:   "",
		Audience:  jwt.ClaimStrings{playbackAudience},
		ExpiresAt: jwt.NewNumericDate(time.Now().Add(10 * time.Minute)),
	})
	noExpiry := signClaims(secret, jwt.SigningMethodHS256, jwt.RegisteredClaims{
		ID:       videoA,
		Subject:  userID,
		Audience: jwt.ClaimStrings{playbackAudience},
	})
	wrongSecret := signClaims("different-secret", jwt.SigningMethodHS256, jwt.RegisteredClaims{
		ID:        videoA,
		Subject:   userID,
		Audience:  jwt.ClaimStrings{playbackAudience},
		ExpiresAt: jwt.NewNumericDate(time.Now().Add(10 * time.Minute)),
	})
	wrongAlg := signClaims(secret, jwt.SigningMethodHS384, jwt.RegisteredClaims{
		ID:        videoA,
		Subject:   userID,
		Audience:  jwt.ClaimStrings{playbackAudience},
		ExpiresAt: jwt.NewNumericDate(time.Now().Add(10 * time.Minute)),
	})

	cases := []struct {
		name    string
		videoID string
		token   string
	}{
		{"missing token", videoA, ""},
		{"malformed token", videoA, "not-a-jwt"},
		{"token signed for video A replayed on video B", videoB, validForA},
		{"expired playback token", videoA, expiredForA},
		{"wrong audience claim", videoA, wrongAudience},
		{"empty subject claim", videoA, missingSubject},
		{"missing exp claim", videoA, noExpiry},
		{"signed with wrong secret", videoA, wrongSecret},
		{"signed with unexpected HMAC algorithm", videoA, wrongAlg},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			path := "/api/videos/" + tc.videoID + "/content"
			if tc.token != "" {
				path += "?token=" + tc.token
			}
			req := httptest.NewRequest(http.MethodGet, path, nil)
			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, req)
			if rec.Code != http.StatusUnauthorized {
				t.Fatalf("got %d, want 401: %s", rec.Code, rec.Body.String())
			}
		})
	}
}

func TestCreatePlayback_RejectsInvalidUUIDBeforeDBQuery(t *testing.T) {
	gin.SetMode(gin.TestMode)
	ctrl := &VideoUploadsController{
		dir:         t.TempDir(),
		playbackKey: []byte("secret"),
	}
	router := gin.New()
	router.GET("/api/videos/:id/playback", func(c *gin.Context) {
		c.Set("userId", uuid.NewString())
		c.Set("username", "tester")
		c.Set("roleId", 1)
		c.Set("roleName", "user")
		ctrl.CreatePlayback(c)
	})

	req := httptest.NewRequest(http.MethodGet, "/api/videos/not-a-uuid/playback", nil)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("got %d, want 404: %s", rec.Code, rec.Body.String())
	}
}

func encodeJPEGBytes(t *testing.T, w, h int) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			img.Set(x, y, color.RGBA{R: 80, G: 120, B: 200, A: 255})
		}
	}
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, img, &jpeg.Options{Quality: 75}); err != nil {
		t.Fatalf("encode jpeg: %v", err)
	}
	return buf.Bytes()
}

func encodePNGBytes(t *testing.T, w, h int) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		t.Fatalf("encode png: %v", err)
	}
	return buf.Bytes()
}

func TestUpdateProfileAvatar_ValidationEdgeCases(t *testing.T) {
	gin.SetMode(gin.TestMode)
	ctrl := NewUserController(nil)
	router := gin.New()
	router.PUT("/api/users/me/avatar", func(c *gin.Context) {
		c.Set("userId", uuid.NewString())
		c.Set("username", "tester")
		c.Set("roleId", 1)
		c.Set("roleName", "user")
		ctrl.UpdateProfileAvatar(c)
	})

	wrongDimensions := encodeJPEGBytes(t, 128, 128)
	png256 := encodePNGBytes(t, 256, 256)
	oversized := bytes.Repeat([]byte("A"), 200*1024)

	cases := []struct {
		name string
		body string
	}{
		{"empty avatar payload", `{"avatar":""}`},
		{"wrong JPEG dimensions (128x128 instead of 256x256)", toAvatarJSON(t, wrongDimensions)},
		{"PNG disguised as avatar instead of JPEG", toAvatarJSON(t, png256)},
		{"oversized byte slice (> 160KB)", toAvatarJSON(t, oversized)},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodPut, "/api/users/me/avatar", strings.NewReader(tc.body))
			req.Header.Set("Content-Type", "application/json")
			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, req)
			if rec.Code != http.StatusBadRequest {
				t.Fatalf("got %d, want 400: %s", rec.Code, rec.Body.String())
			}
		})
	}
}

func toAvatarJSON(t *testing.T, raw []byte) string {
	t.Helper()
	var buf bytes.Buffer
	buf.WriteString(`{"avatar":"`)
	buf.WriteString(base64.StdEncoding.EncodeToString(raw))
	buf.WriteString(`"}`)
	return buf.String()
}
