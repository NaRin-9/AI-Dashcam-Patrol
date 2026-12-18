package auth

import (
	"ai-dashcam-patrol/backend/internal/entities/user"
	"github.com/golang-jwt/jwt/v5"
)

// RegisterRequest คำขอลงทะเบียนผู้ใช้ใหม่
type RegisterRequest struct {
	Username     string `json:"username" binding:"required,min=3,max=100"`
	Email        string `json:"email" binding:"required,email"`
	Password     string `json:"password" binding:"required,min=8"`
	FirstName    string `json:"firstName"`
	LastName     string `json:"lastName"`
	DepartmentID *int   `json:"departmentId"`
}

// LoginRequest คำขอเข้าสู่ระบบ
type LoginRequest struct {
	Username   string `json:"username" binding:"required"`
	Password   string `json:"password" binding:"required"`
	RememberMe bool   `json:"rememberMe"`
}

// AuthResponse ส่งกลับหลังจาก login/register สำเร็จ
type AuthResponse struct {
	User        user.User `json:"user"`
	AccessToken string    `json:"accessToken"`
}

// TokenClaims ข้อมูลที่เก็บไว้ใน JWT
type TokenClaims struct {
	UserID   string `json:"userId"`
	Username string `json:"username"`
	RoleID   int    `json:"roleId"`
	RoleName string `json:"role"`
	jwt.RegisteredClaims
}

// ForgotPasswordRequest คำขอส่ง OTP ไปยังอีเมลสำหรับรีเซ็ตรหัสผ่าน
type ForgotPasswordRequest struct {
	Email string `json:"email" binding:"required,email"`
}

// VerifyOTPRequest คำขอตรวจสอบรหัส OTP 6 หลัก
type VerifyOTPRequest struct {
	Email string `json:"email" binding:"required,email"`
	OTP   string `json:"otp" binding:"required,len=6"`
}

// VerifyOTPResponse ส่ง resetToken กลับหลังยืนยัน OTP ถูกต้อง
type VerifyOTPResponse struct {
	ResetToken string `json:"resetToken"`
}

// ResetPasswordRequest คำขอตั้งรหัสผ่านใหม่ด้วย resetToken
type ResetPasswordRequest struct {
	ResetToken string `json:"resetToken" binding:"required"`
	Password   string `json:"password" binding:"required,min=8"`
}
