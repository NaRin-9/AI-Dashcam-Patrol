// controllers/auth: จัดการ endpoint เกี่ยวกับ authentication
package controllers

import (
	"errors"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"

	"ai-dashcam-patrol/backend/internal/entities/auth"
	"ai-dashcam-patrol/backend/internal/middleware"
	"ai-dashcam-patrol/backend/internal/services"
)

// AuthController จัดการ endpoint สำหรับ authentication
type AuthController struct {
	authService *services.AuthService
	userService *services.UserService
}

// NewAuthController สร้าง AuthController ใหม่
func NewAuthController(authService *services.AuthService, userService *services.UserService) *AuthController {
	return &AuthController{authService: authService, userService: userService}
}

// refreshTokenMaxAge อายุ cookie ของ refresh token (7 วัน)
const refreshTokenMaxAge = 7 * 24 * 60 * 60

// Register ลงทะเบียนผู้ใช้ใหม่: POST /api/auth/register
func (ctrl *AuthController) Register(c *gin.Context) {
	var req auth.RegisterRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if len(req.Password) > 72 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "รหัสผ่านต้องมีขนาดไม่เกิน 72 ไบต์"})
		return
	}

	user, err := ctrl.authService.Register(c.Request.Context(), req)
	if err != nil {
		switch {
		case errors.Is(err, services.ErrUserAlreadyExists):
			c.JSON(http.StatusConflict, gin.H{"error": err.Error()})
		case errors.Is(err, services.ErrInvalidDepartment):
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		default:
			_ = c.Error(err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "สมัครสมาชิกไม่สำเร็จ"})
		}
		return
	}

	// Login อัตโนมัติหลังลงทะเบียน
	loginReq := auth.LoginRequest{Username: req.Username, Password: req.Password, RememberMe: true}
	resp, refreshToken, rememberMe, err := ctrl.authService.Login(c.Request.Context(), loginReq)
	if err != nil {
		// ลงทะเบียนสำเร็จแต่ login ไม่ได้ — ส่ง user กลับไปโดยไม่มี token
		c.JSON(http.StatusCreated, gin.H{"user": user})
		return
	}

	setRefreshTokenCookie(c, refreshToken, rememberMe, ctrl.refreshCookieMaxAge())
	c.JSON(http.StatusCreated, resp)
}

// Login เข้าสู่ระบบ: POST /api/auth/login
func (ctrl *AuthController) Login(c *gin.Context) {
	var req auth.LoginRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "กรุณากรอกข้อมูลเข้าสู่ระบบให้ถูกต้อง"})
		return
	}

	resp, refreshToken, rememberMe, err := ctrl.authService.Login(c.Request.Context(), req)
	if err != nil {
		switch {
		case errors.Is(err, services.ErrInvalidCredentials), errors.Is(err, services.ErrAccountDeactivated):
			c.JSON(http.StatusUnauthorized, gin.H{"error": err.Error()})
		default:
			_ = c.Error(err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "เข้าสู่ระบบไม่สำเร็จ"})
		}
		return
	}

	setRefreshTokenCookie(c, refreshToken, rememberMe, ctrl.refreshCookieMaxAge())
	c.JSON(http.StatusOK, resp)
}

// RefreshToken ต่ออายุ token: POST /api/auth/refresh
func (ctrl *AuthController) RefreshToken(c *gin.Context) {
	rawToken, err := c.Cookie("refresh_token")
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "refresh token not found"})
		return
	}

	resp, newRefreshToken, rememberMe, err := ctrl.authService.RefreshToken(c.Request.Context(), rawToken)
	if err != nil {
		clearRefreshTokenCookie(c)
		switch {
		case errors.Is(err, services.ErrInvalidRefreshToken), errors.Is(err, services.ErrRefreshTokenExpired), errors.Is(err, services.ErrAccountDeactivated):
			c.JSON(http.StatusUnauthorized, gin.H{"error": err.Error()})
		default:
			_ = c.Error(err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "ต่ออายุ session ไม่สำเร็จ"})
		}
		return
	}

	setRefreshTokenCookie(c, newRefreshToken, rememberMe, ctrl.refreshCookieMaxAge())
	c.JSON(http.StatusOK, resp)
}

// Logout ออกจากระบบ: POST /api/auth/logout
func (ctrl *AuthController) Logout(c *gin.Context) {
	rawToken, err := c.Cookie("refresh_token")
	if err == nil {
		_ = ctrl.authService.Logout(c.Request.Context(), rawToken)
	}

	clearRefreshTokenCookie(c)
	c.JSON(http.StatusOK, gin.H{"message": "logged out"})
}

// GetMe ดึงข้อมูล user ปัจจุบัน: GET /api/auth/me
func (ctrl *AuthController) GetMe(c *gin.Context) {
	currentUser := middleware.GetCurrentUser(c)
	user, err := ctrl.userService.GetByID(c.Request.Context(), currentUser.ID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "user not found"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"user": user})
}

// ForgotPassword ส่ง OTP ไปยังอีเมลสำหรับรีเซ็ตรหัสผ่าน: POST /api/auth/forgot-password
func (ctrl *AuthController) ForgotPassword(c *gin.Context) {
	var req auth.ForgotPasswordRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "please enter a valid email address"})
		return
	}

	if err := ctrl.authService.ForgotPassword(c.Request.Context(), req.Email); err != nil {
		switch {
		case errors.Is(err, services.ErrUserNotFound), errors.Is(err, services.ErrAccountDeactivated):
			// คืน 200 เสมอเพื่อไม่ให้บุคคลภายนอกเช็คได้ว่าอีเมลใดมีบัญชีในระบบ
			c.JSON(http.StatusOK, gin.H{"message": "if an active account exists for this email, a verification code has been sent"})
		case errors.Is(err, services.ErrOTPTooSoon):
			c.JSON(http.StatusTooManyRequests, gin.H{"error": err.Error()})
		default:
			_ = c.Error(err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to send verification code"})
		}
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "verification code sent"})
}

// VerifyOTP ตรวจสอบรหัส OTP 6 หลัก: POST /api/auth/verify-otp
func (ctrl *AuthController) VerifyOTP(c *gin.Context) {
	var req auth.VerifyOTPRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "please enter a valid email and 6-digit verification code"})
		return
	}

	resetToken, err := ctrl.authService.VerifyResetOTP(c.Request.Context(), req.Email, req.OTP)
	if err != nil {
		switch {
		case errors.Is(err, services.ErrAccountDeactivated):
			c.JSON(http.StatusForbidden, gin.H{"error": "account is deactivated"})
		case errors.Is(err, services.ErrInvalidOTP),
			errors.Is(err, services.ErrOTPExpired),
			errors.Is(err, services.ErrTooManyOTPAttempts):
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		default:
			_ = c.Error(err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to verify otp"})
		}
		return
	}

	c.JSON(http.StatusOK, auth.VerifyOTPResponse{ResetToken: resetToken})
}

// ResetPassword ตั้งรหัสผ่านใหม่ด้วย resetToken: POST /api/auth/reset-password
func (ctrl *AuthController) ResetPassword(c *gin.Context) {
	var req auth.ResetPasswordRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "password must be at least 8 characters"})
		return
	}
	if len(req.Password) > 72 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "password must be at most 72 bytes"})
		return
	}

	if err := ctrl.authService.ResetPassword(c.Request.Context(), req.ResetToken, req.Password); err != nil {
		switch {
		case errors.Is(err, services.ErrAccountDeactivated):
			c.JSON(http.StatusForbidden, gin.H{"error": "account is deactivated"})
		case errors.Is(err, services.ErrInvalidResetToken), errors.Is(err, services.ErrResetTokenExpired):
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		default:
			_ = c.Error(err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to reset password"})
		}
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "password reset successfully"})
}

func (ctrl *AuthController) refreshCookieMaxAge() int {
	if ctrl.authService != nil {
		return ctrl.authService.RefreshCookieMaxAge()
	}
	return refreshTokenMaxAge
}

func isSecureRequest(c *gin.Context) bool {
	return c.Request != nil && (c.Request.TLS != nil || strings.EqualFold(c.GetHeader("X-Forwarded-Proto"), "https"))
}

// setRefreshTokenCookie ตั้งค่า cookie สำหรับ refresh token (ถ้า rememberMe=false จะใช้ maxAge=0 เป็น session cookie)
func setRefreshTokenCookie(c *gin.Context, token string, rememberMe bool, maxAgeSeconds ...int) {
	maxAge := 0
	if rememberMe {
		maxAge = refreshTokenMaxAge
		if len(maxAgeSeconds) > 0 && maxAgeSeconds[0] > 0 {
			maxAge = maxAgeSeconds[0]
		}
	}
	c.SetSameSite(http.SameSiteLaxMode)
	c.SetCookie("refresh_token", token, maxAge, "/api/auth", "", isSecureRequest(c), true)
}

// clearRefreshTokenCookie ลบ cookie ของ refresh token
func clearRefreshTokenCookie(c *gin.Context) {
	c.SetSameSite(http.SameSiteLaxMode)
	c.SetCookie("refresh_token", "", -1, "/api/auth", "", isSecureRequest(c), true)
}
