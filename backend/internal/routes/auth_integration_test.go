package routes_test

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"ai-dashcam-patrol/backend/internal/entities/auth"

	"github.com/google/uuid"
)

type spyMailSender struct {
	sentTo  string
	sentOTP string
	calls   int
}

func (s *spyMailSender) SendPasswordResetOTP(toEmail, otp string) error {
	s.sentTo = toEmail
	s.sentOTP = otp
	s.calls++
	return nil
}

func doJSONRequest(t *testing.T, router http.Handler, method, path string, body any, bearer string, cookies ...*http.Cookie) *httptest.ResponseRecorder {
	t.Helper()
	var buf bytes.Buffer
	if body != nil {
		if err := json.NewEncoder(&buf).Encode(body); err != nil {
			t.Fatalf("encode request body: %v", err)
		}
	}
	req := httptest.NewRequest(method, path, &buf)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if bearer != "" {
		req.Header.Set("Authorization", bearer)
	}
	for _, ck := range cookies {
		req.AddCookie(ck)
	}
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	return rec
}

func findCookie(t *testing.T, rec *httptest.ResponseRecorder, name string) *http.Cookie {
	t.Helper()
	for _, ck := range rec.Result().Cookies() {
		if ck.Name == name {
			return ck
		}
	}
	return nil
}

func registerUserViaRouter(t *testing.T, router http.Handler, username, email, password string) (*httptest.ResponseRecorder, auth.AuthResponse) {
	t.Helper()
	rec := doJSONRequest(t, router, http.MethodPost, "/api/auth/register", auth.RegisterRequest{
		Username:  username,
		Email:     email,
		Password:  password,
		FirstName: "Test",
		LastName:  "User",
	}, "")
	var resp auth.AuthResponse
	if rec.Code == http.StatusCreated {
		if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
			t.Fatalf("decode register response: %v", err)
		}
	}
	return rec, resp
}

func TestAuthSessionFlowThroughRouter(t *testing.T) {
	db := openTestDB(t)
	router, _ := newTestRouter(t, db, t.TempDir())

	suffix := uuid.NewString()[:8]
	username := "it_auth_" + suffix
	email := username + "@example.test"
	password := "StrongPass123!"

	regRec, regResp := registerUserViaRouter(t, router, username, email, password)
	if regRec.Code != http.StatusCreated {
		t.Fatalf("register: got %d, body=%s", regRec.Code, regRec.Body.String())
	}
	if regResp.AccessToken == "" || regResp.User.ID == "" {
		t.Fatalf("register missing token or user: %+v", regResp)
	}
	t.Cleanup(func() {
		_, _ = db.Exec(`DELETE FROM refresh_tokens WHERE user_id = $1`, regResp.User.ID)
		_, _ = db.Exec(`DELETE FROM password_reset_otps WHERE user_id = $1`, regResp.User.ID)
		_, _ = db.Exec(`DELETE FROM users WHERE id = $1`, regResp.User.ID)
	})

	regCookie := findCookie(t, regRec, "refresh_token")
	if regCookie == nil || regCookie.Value == "" || !regCookie.HttpOnly {
		t.Fatalf("expected HttpOnly refresh_token cookie on register, got %+v", regCookie)
	}

	// Duplicate registration should fail with 409.
	dupRec, _ := registerUserViaRouter(t, router, username, email, password)
	if dupRec.Code != http.StatusConflict {
		t.Fatalf("duplicate register: got %d, want 409", dupRec.Code)
	}

	// GET /api/auth/me with access token returned from register.
	meRec := doJSONRequest(t, router, http.MethodGet, "/api/auth/me", nil, "Bearer "+regResp.AccessToken)
	if meRec.Code != http.StatusOK {
		t.Fatalf("GET /api/auth/me: got %d, body=%s", meRec.Code, meRec.Body.String())
	}
	var meBody struct {
		User struct {
			ID       string `json:"id"`
			Username string `json:"username"`
			Email    string `json:"email"`
			RoleName string `json:"role"`
		} `json:"user"`
	}
	if err := json.Unmarshal(meRec.Body.Bytes(), &meBody); err != nil {
		t.Fatalf("decode /api/auth/me: %v", err)
	}
	if meBody.User.ID != regResp.User.ID || meBody.User.Username != username || meBody.User.Email != email {
		t.Fatalf("unexpected /api/auth/me user: %+v", meBody.User)
	}

	// Wrong password should fail with 401.
	badLogin := doJSONRequest(t, router, http.MethodPost, "/api/auth/login", auth.LoginRequest{
		Username: username,
		Password: "WrongPassword123!",
	}, "")
	if badLogin.Code != http.StatusUnauthorized {
		t.Fatalf("wrong password login: got %d, want 401", badLogin.Code)
	}

	// Valid login creates refresh_token cookie and DB row.
	loginRec := doJSONRequest(t, router, http.MethodPost, "/api/auth/login", auth.LoginRequest{
		Username:   username,
		Password:   password,
		RememberMe: true,
	}, "")
	if loginRec.Code != http.StatusOK {
		t.Fatalf("login: got %d, body=%s", loginRec.Code, loginRec.Body.String())
	}
	var loginResp auth.AuthResponse
	if err := json.Unmarshal(loginRec.Body.Bytes(), &loginResp); err != nil {
		t.Fatalf("decode login response: %v", err)
	}
	loginCookie := findCookie(t, loginRec, "refresh_token")
	if loginCookie == nil || loginCookie.Value == "" || !loginCookie.HttpOnly || loginCookie.MaxAge <= 0 {
		t.Fatalf("expected persistent HttpOnly refresh_token cookie on login, got %+v", loginCookie)
	}

	var tokenCount int
	if err := db.QueryRow(`SELECT COUNT(*) FROM refresh_tokens WHERE user_id = $1`, regResp.User.ID).Scan(&tokenCount); err != nil {
		t.Fatalf("count refresh_tokens after login: %v", err)
	}
	if tokenCount != 2 {
		t.Fatalf("expected 2 refresh_tokens rows (register + login), got %d", tokenCount)
	}

	// Refresh rotates the refresh token and returns a new access token.
	refreshRec := doJSONRequest(t, router, http.MethodPost, "/api/auth/refresh", nil, "", loginCookie)
	if refreshRec.Code != http.StatusOK {
		t.Fatalf("refresh: got %d, body=%s", refreshRec.Code, refreshRec.Body.String())
	}
	var refreshResp auth.AuthResponse
	if err := json.Unmarshal(refreshRec.Body.Bytes(), &refreshResp); err != nil {
		t.Fatalf("decode refresh response: %v", err)
	}
	if refreshResp.AccessToken == "" {
		t.Fatal("expected non-empty accessToken after refresh")
	}
	rotatedCookie := findCookie(t, refreshRec, "refresh_token")
	if rotatedCookie == nil || rotatedCookie.Value == "" || rotatedCookie.Value == loginCookie.Value {
		t.Fatalf("expected rotated refresh_token cookie, old=%q new=%+v", loginCookie.Value, rotatedCookie)
	}

	// Old refresh token should no longer be accepted.
	reuseRec := doJSONRequest(t, router, http.MethodPost, "/api/auth/refresh", nil, "", loginCookie)
	if reuseRec.Code != http.StatusUnauthorized {
		t.Fatalf("reusing old refresh token: got %d, want 401", reuseRec.Code)
	}

	// Logout clears cookie and deletes the refresh_tokens row.
	logoutRec := doJSONRequest(t, router, http.MethodPost, "/api/auth/logout", nil, "Bearer "+refreshResp.AccessToken, rotatedCookie)
	if logoutRec.Code != http.StatusOK {
		t.Fatalf("logout: got %d, body=%s", logoutRec.Code, logoutRec.Body.String())
	}
	clearedCookie := findCookie(t, logoutRec, "refresh_token")
	if clearedCookie == nil || clearedCookie.MaxAge >= 0 {
		t.Fatalf("expected cleared refresh_token cookie on logout, got %+v", clearedCookie)
	}

	if err := db.QueryRow(`SELECT COUNT(*) FROM refresh_tokens WHERE user_id = $1`, regResp.User.ID).Scan(&tokenCount); err != nil {
		t.Fatalf("count refresh_tokens after logout: %v", err)
	}
	if tokenCount != 1 {
		t.Fatalf("expected 1 remaining refresh_tokens row after logout, got %d", tokenCount)
	}

	afterLogoutRefresh := doJSONRequest(t, router, http.MethodPost, "/api/auth/refresh", nil, "", rotatedCookie)
	if afterLogoutRefresh.Code != http.StatusUnauthorized {
		t.Fatalf("refresh after logout: got %d, want 401", afterLogoutRefresh.Code)
	}
}

func TestPasswordResetFlowThroughRouter(t *testing.T) {
	db := openTestDB(t)
	mailer := &spyMailSender{}
	router, _ := newTestRouter(t, db, t.TempDir(), mailer)

	suffix := uuid.NewString()[:8]
	username := "it_reset_" + suffix
	email := username + "@example.test"
	oldPassword := "OldPassword123!"
	newPassword := "NewPassword456!"

	regRec, regResp := registerUserViaRouter(t, router, username, email, oldPassword)
	if regRec.Code != http.StatusCreated {
		t.Fatalf("register: got %d, body=%s", regRec.Code, regRec.Body.String())
	}
	t.Cleanup(func() {
		_, _ = db.Exec(`DELETE FROM refresh_tokens WHERE user_id = $1`, regResp.User.ID)
		_, _ = db.Exec(`DELETE FROM password_reset_otps WHERE user_id = $1`, regResp.User.ID)
		_, _ = db.Exec(`DELETE FROM users WHERE id = $1`, regResp.User.ID)
	})

	// Unknown email returns 200 without sending mail.
	unknownRec := doJSONRequest(t, router, http.MethodPost, "/api/auth/forgot-password", auth.ForgotPasswordRequest{
		Email: "unknown_" + suffix + "@example.test",
	}, "")
	if unknownRec.Code != http.StatusOK || mailer.calls != 0 {
		t.Fatalf("unknown email forgot-password: code=%d mailCalls=%d", unknownRec.Code, mailer.calls)
	}

	// Real user email sends a 6-digit OTP and stores it in password_reset_otps.
	forgotRec := doJSONRequest(t, router, http.MethodPost, "/api/auth/forgot-password", auth.ForgotPasswordRequest{
		Email: email,
	}, "")
	if forgotRec.Code != http.StatusOK {
		t.Fatalf("forgot-password: got %d, body=%s", forgotRec.Code, forgotRec.Body.String())
	}
	if mailer.calls != 1 || mailer.sentTo != email || len(mailer.sentOTP) != 6 {
		t.Fatalf("unexpected mailer state: %+v", mailer)
	}

	// Resend within cooldown returns 429.
	cooldownRec := doJSONRequest(t, router, http.MethodPost, "/api/auth/forgot-password", auth.ForgotPasswordRequest{
		Email: email,
	}, "")
	if cooldownRec.Code != http.StatusTooManyRequests {
		t.Fatalf("forgot-password cooldown: got %d, want 429", cooldownRec.Code)
	}

	// Wrong OTP returns 400 and increments attempts in DB.
	wrongOTP := "000000"
	if mailer.sentOTP == wrongOTP {
		wrongOTP = "999999"
	}
	wrongRec := doJSONRequest(t, router, http.MethodPost, "/api/auth/verify-otp", auth.VerifyOTPRequest{
		Email: email,
		OTP:   wrongOTP,
	}, "")
	if wrongRec.Code != http.StatusBadRequest {
		t.Fatalf("wrong otp: got %d, want 400", wrongRec.Code)
	}
	var attempts int
	if err := db.QueryRow(`SELECT attempts FROM password_reset_otps WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1`, regResp.User.ID).Scan(&attempts); err != nil {
		t.Fatalf("read otp attempts: %v", err)
	}
	if attempts != 1 {
		t.Fatalf("expected attempts=1 after wrong otp, got %d", attempts)
	}

	// Expired OTP is rejected with 400.
	if _, err := db.Exec(`UPDATE password_reset_otps SET expires_at = NOW() - INTERVAL '1 minute' WHERE user_id = $1`, regResp.User.ID); err != nil {
		t.Fatalf("expire otp: %v", err)
	}
	expiredRec := doJSONRequest(t, router, http.MethodPost, "/api/auth/verify-otp", auth.VerifyOTPRequest{
		Email: email,
		OTP:   mailer.sentOTP,
	}, "")
	if expiredRec.Code != http.StatusBadRequest {
		t.Fatalf("expired otp: got %d, want 400", expiredRec.Code)
	}

	// Valid unexpired OTP returns a resetToken.
	if _, err := db.Exec(`UPDATE password_reset_otps SET expires_at = NOW() + INTERVAL '5 minutes' WHERE user_id = $1`, regResp.User.ID); err != nil {
		t.Fatalf("restore otp expiry: %v", err)
	}
	verifyRec := doJSONRequest(t, router, http.MethodPost, "/api/auth/verify-otp", auth.VerifyOTPRequest{
		Email: email,
		OTP:   mailer.sentOTP,
	}, "")
	if verifyRec.Code != http.StatusOK {
		t.Fatalf("verify otp: got %d, body=%s", verifyRec.Code, verifyRec.Body.String())
	}
	var verifyResp auth.VerifyOTPResponse
	if err := json.Unmarshal(verifyRec.Body.Bytes(), &verifyResp); err != nil || verifyResp.ResetToken == "" {
		t.Fatalf("decode verify otp response: %v body=%s", err, verifyRec.Body.String())
	}

	// Reset password succeeds.
	resetRec := doJSONRequest(t, router, http.MethodPost, "/api/auth/reset-password", auth.ResetPasswordRequest{
		ResetToken: verifyResp.ResetToken,
		Password:   newPassword,
	}, "")
	if resetRec.Code != http.StatusOK {
		t.Fatalf("reset password: got %d, body=%s", resetRec.Code, resetRec.Body.String())
	}

	// Reusing resetToken is rejected.
	reuseResetRec := doJSONRequest(t, router, http.MethodPost, "/api/auth/reset-password", auth.ResetPasswordRequest{
		ResetToken: verifyResp.ResetToken,
		Password:   "AnotherPass789!",
	}, "")
	if reuseResetRec.Code != http.StatusBadRequest {
		t.Fatalf("reuse reset token: got %d, want 400", reuseResetRec.Code)
	}

	// Old password fails; new password succeeds.
	oldLogin := doJSONRequest(t, router, http.MethodPost, "/api/auth/login", auth.LoginRequest{
		Username: username,
		Password: oldPassword,
	}, "")
	if oldLogin.Code != http.StatusUnauthorized {
		t.Fatalf("login with old password: got %d, want 401", oldLogin.Code)
	}
	newLogin := doJSONRequest(t, router, http.MethodPost, "/api/auth/login", auth.LoginRequest{
		Username: username,
		Password: newPassword,
	}, "")
	if newLogin.Code != http.StatusOK {
		t.Fatalf("login with new password: got %d, body=%s", newLogin.Code, newLogin.Body.String())
	}
}
