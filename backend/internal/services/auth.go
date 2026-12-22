// services/auth: จัดการ authentication — register, login, refresh, logout
package services

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"math/big"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"github.com/lib/pq"
	"golang.org/x/crypto/bcrypt"

	"ai-dashcam-patrol/backend/internal/config"
	"ai-dashcam-patrol/backend/internal/entities/auth"
	"ai-dashcam-patrol/backend/internal/entities/refreshtoken"
	"ai-dashcam-patrol/backend/internal/entities/user"
)

// AuthService จัดการ authentication ทั้งหมด
type AuthService struct {
	db     *sql.DB
	cfg    *config.Config
	mailer MailSender
}

const (
	otpValidityDuration        = 5 * time.Minute
	resetTokenValidityDuration = 10 * time.Minute
	otpResendCooldown          = 60 * time.Second
	maxOTPAttempts             = 5
)

var (
	ErrInvalidCredentials  = errors.New("ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง")
	ErrAccountDeactivated  = errors.New("บัญชีผู้ใช้ถูกปิดใช้งาน")
	ErrInvalidRefreshToken = errors.New("refresh token ไม่ถูกต้อง")
	ErrRefreshTokenExpired = errors.New("refresh token หมดอายุ")
	ErrUserAlreadyExists   = errors.New("ชื่อผู้ใช้หรืออีเมลนี้ถูกใช้งานแล้ว")
	ErrInvalidDepartment   = errors.New("ไม่พบแผนกที่ระบุ")
	ErrInvalidOTP          = errors.New("invalid otp")
	ErrOTPExpired          = errors.New("otp expired")
	ErrOTPTooSoon          = errors.New("please wait before requesting a new verification code")
	ErrTooManyOTPAttempts  = errors.New("too many invalid attempts, please request a new code")
	ErrInvalidResetToken   = errors.New("invalid reset token")
	ErrResetTokenExpired   = errors.New("reset session expired, please verify otp again")
)

// NewAuthService สร้าง AuthService ใหม่
func NewAuthService(db *sql.DB, cfg *config.Config, mailer ...MailSender) *AuthService {
	var m MailSender = NewSMTPMailer(cfg)
	if len(mailer) > 0 && mailer[0] != nil {
		m = mailer[0]
	}
	return &AuthService{db: db, cfg: cfg, mailer: m}
}

// RefreshCookieMaxAge คืนค่าอายุ cookie (วินาที) จาก JWT_REFRESH_EXPIRY
func (s *AuthService) RefreshCookieMaxAge() int {
	return int(s.cfg.JWTRefreshExpiry.Seconds())
}

// Register ลงทะเบียนผู้ใช้ใหม่ ด้วย role เริ่มต้นเป็น user (role_id=1)
func (s *AuthService) Register(ctx context.Context, req auth.RegisterRequest) (*user.User, error) {
	req.Username = strings.TrimSpace(req.Username)
	req.Email = strings.ToLower(strings.TrimSpace(req.Email))
	if len(req.Password) > 72 {
		return nil, ErrPasswordTooLong
	}

	var existing int
	if err := s.db.QueryRowContext(ctx,
		`SELECT COUNT(*) FROM users WHERE LOWER(username) = LOWER($1) OR LOWER(email) = LOWER($1) OR LOWER(username) = LOWER($2) OR LOWER(email) = LOWER($2)`,
		req.Username, req.Email,
	).Scan(&existing); err != nil {
		return nil, fmt.Errorf("cannot check existing user: %w", err)
	}
	if existing > 0 {
		return nil, ErrUserAlreadyExists
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	if err != nil {
		return nil, fmt.Errorf("cannot hash password: %w", err)
	}

	var user user.User
	
	err = s.db.QueryRowContext(ctx,
		`INSERT INTO users (username, email, first_name, last_name, department_id, password_hash, role_id)
		 VALUES ($1, $2, $3, $4, $5, $6, 1)
		 RETURNING id, username, email, COALESCE(first_name, ''), COALESCE(last_name, ''), department_id, password_hash, role_id, is_active, created_at, updated_at`,
		req.Username, req.Email, req.FirstName, req.LastName, req.DepartmentID, string(hash),
	).Scan(&user.ID, &user.Username, &user.Email, &user.FirstName, &user.LastName, &user.DepartmentID, &user.PasswordHash,
		&user.RoleID, &user.IsActive, &user.CreatedAt, &user.UpdatedAt)
	if err != nil {
		var pgErr *pq.Error
		if errors.As(err, &pgErr) {
			switch pgErr.Code {
			case "23505":
				return nil, ErrUserAlreadyExists
			case "23503":
				return nil, ErrInvalidDepartment
			}
		}
		return nil, fmt.Errorf("cannot create user: %w", err)
	}
	user.RoleName = "user"
	return &user, nil
}

// sessionOnlyRefreshExpiry อายุสูงสุดในฐานข้อมูลสำหรับ session ที่ไม่เลือก "จดจำการเข้าสู่ระบบ"
const sessionOnlyRefreshExpiry = 24 * time.Hour

func (s *AuthService) refreshExpiryFor(rememberMe bool) time.Duration {
	if rememberMe {
		return s.cfg.JWTRefreshExpiry
	}
	return min(s.cfg.JWTRefreshExpiry, sessionOnlyRefreshExpiry)
}

func (s *AuthService) issueSessionTokens(ctx context.Context, usr user.User, rememberMe bool) (*auth.AuthResponse, string, bool, error) {
	accessToken, err := s.GenerateAccessToken(usr)
	if err != nil {
		return nil, "", false, err
	}

	refreshToken := s.GenerateRefreshToken()
	tokenHash := s.HashToken(refreshToken)

	_, err = s.db.ExecContext(ctx,
		`INSERT INTO refresh_tokens (user_id, token_hash, remember_me, expires_at)
		 VALUES ($1, $2, $3, $4)`,
		usr.ID, tokenHash, rememberMe, time.Now().Add(s.refreshExpiryFor(rememberMe)),
	)
	if err != nil {
		return nil, "", false, fmt.Errorf("cannot store refresh token: %w", err)
	}

	return &auth.AuthResponse{
		User:        usr,
		AccessToken: accessToken,
	}, refreshToken, rememberMe, nil
}

// Login ตรวจสอบ credentials แล้วสร้าง tokens (รองรับทั้ง username และ email แบบ case-insensitive)
func (s *AuthService) Login(ctx context.Context, req auth.LoginRequest) (*auth.AuthResponse, string, bool, error) {
	var usr user.User
	err := s.db.QueryRowContext(ctx,
		`SELECT u.id, u.username, u.email, COALESCE(u.first_name, ''), COALESCE(u.last_name, ''),
		        u.department_id, COALESCE(d.name, ''),
		        u.password_hash, u.role_id, r.name, u.is_active, u.created_at, u.updated_at
		 FROM users u
		 JOIN roles r ON u.role_id = r.id
		 LEFT JOIN departments d ON u.department_id = d.id
		 WHERE LOWER(u.username) = LOWER($1) OR LOWER(u.email) = LOWER($1)`,
		req.Username,
	).Scan(&usr.ID, &usr.Username, &usr.Email, &usr.FirstName, &usr.LastName,
		&usr.DepartmentID, &usr.DepartmentName,
		&usr.PasswordHash, &usr.RoleID, &usr.RoleName, &usr.IsActive, &usr.CreatedAt, &usr.UpdatedAt)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, "", false, ErrInvalidCredentials
		}
		return nil, "", false, fmt.Errorf("cannot query user: %w", err)
	}

	if !usr.IsActive {
		return nil, "", false, ErrAccountDeactivated
	}

	if err := bcrypt.CompareHashAndPassword([]byte(usr.PasswordHash), []byte(req.Password)); err != nil {
		return nil, "", false, ErrInvalidCredentials
	}

	return s.issueSessionTokens(ctx, usr, req.RememberMe)
}

// RefreshToken ตรวจสอบ refresh token แล้วสร้าง pair ใหม่ (token rotation) โดยคงสถานะ rememberMe เดิม
func (s *AuthService) RefreshToken(ctx context.Context, rawToken string) (*auth.AuthResponse, string, bool, error) {
	tokenHash := s.HashToken(rawToken)

	var rt refreshtoken.RefreshToken
	// ลบและดึงแถวในคำสั่งเดียวเพื่อป้องกันการหมุน token ซ้ำจากคำขอที่เข้ามาพร้อมกัน
	err := s.db.QueryRowContext(ctx,
		`DELETE FROM refresh_tokens WHERE token_hash = $1
		 RETURNING id, user_id, expires_at, remember_me`,
		tokenHash,
	).Scan(&rt.ID, &rt.UserID, &rt.ExpiresAt, &rt.RememberMe)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, "", false, ErrInvalidRefreshToken
		}
		return nil, "", false, fmt.Errorf("cannot rotate refresh token: %w", err)
	}

	if time.Now().After(rt.ExpiresAt) {
		return nil, "", false, ErrRefreshTokenExpired
	}

	// ดึงข้อมูล user
	var usr user.User
	err = s.db.QueryRowContext(ctx,
		`SELECT u.id, u.username, u.email, COALESCE(u.first_name, ''), COALESCE(u.last_name, ''),
		        u.department_id, COALESCE(d.name, ''),
		        u.password_hash, u.role_id, r.name, u.is_active, u.created_at, u.updated_at
		 FROM users u
		 JOIN roles r ON u.role_id = r.id
		 LEFT JOIN departments d ON u.department_id = d.id
		 WHERE u.id = $1`,
		rt.UserID,
	).Scan(&usr.ID, &usr.Username, &usr.Email, &usr.FirstName, &usr.LastName,
		&usr.DepartmentID, &usr.DepartmentName,
		&usr.PasswordHash, &usr.RoleID, &usr.RoleName, &usr.IsActive, &usr.CreatedAt, &usr.UpdatedAt)
	if err != nil {
		return nil, "", false, fmt.Errorf("cannot query user: %w", err)
	}

	if !usr.IsActive {
		return nil, "", false, ErrAccountDeactivated
	}

	return s.issueSessionTokens(ctx, usr, rt.RememberMe)
}

// Logout ลบ refresh token เฉพาะตัว
func (s *AuthService) Logout(ctx context.Context, rawToken string) error {
	tokenHash := s.HashToken(rawToken)
	_, err := s.db.ExecContext(ctx, `DELETE FROM refresh_tokens WHERE token_hash = $1`, tokenHash)
	return err
}

// GenerateAccessToken สร้าง JWT access token
func (s *AuthService) GenerateAccessToken(user user.User) (string, error) {
	claims := auth.TokenClaims{
		UserID:   user.ID,
		Username: user.Username,
		RoleID:   user.RoleID,
		RoleName: user.RoleName,
		RegisteredClaims: jwt.RegisteredClaims{
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(s.cfg.JWTAccessExpiry)),
			IssuedAt:  jwt.NewNumericDate(time.Now()),
		},
	}

	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return token.SignedString([]byte(s.cfg.JWTSecret))
}

// GenerateRefreshToken สร้าง random UUID เป็น refresh token
func (s *AuthService) GenerateRefreshToken() string {
	return uuid.New().String()
}

// HashToken สร้าง SHA-256 hash ของ token สำหรับเก็บในฐานข้อมูล
func (s *AuthService) HashToken(token string) string {
	h := sha256.Sum256([]byte(token))
	return hex.EncodeToString(h[:])
}

// ForgotPassword สร้าง OTP 6 หลักและส่งไปยังอีเมลของผู้ใช้
func (s *AuthService) ForgotPassword(ctx context.Context, email string) error {
	cleanEmail := strings.TrimSpace(email)

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin forgot password tx: %w", err)
	}
	defer tx.Rollback()

	// ล็อกแถวผู้ใช้ใน transaction เพื่อกันการขอ OTP ซ้ำซ้อนพร้อมกัน
	var userID, userEmail string
	var isActive bool
	err = tx.QueryRowContext(ctx,
		`SELECT id, email, is_active FROM users WHERE LOWER(email) = LOWER($1) FOR UPDATE`,
		cleanEmail,
	).Scan(&userID, &userEmail, &isActive)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return ErrUserNotFound
		}
		return fmt.Errorf("cannot query user by email: %w", err)
	}
	if !isActive {
		return ErrAccountDeactivated
	}

	var lastCreatedAt time.Time
	err = tx.QueryRowContext(ctx,
		`SELECT created_at FROM password_reset_otps
		 WHERE user_id = $1 AND used_at IS NULL
		 ORDER BY created_at DESC LIMIT 1`,
		userID,
	).Scan(&lastCreatedAt)
	if err == nil && time.Since(lastCreatedAt) < otpResendCooldown {
		return ErrOTPTooSoon
	}
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return fmt.Errorf("cannot check otp cooldown: %w", err)
	}

	otp, err := generateOTPCode()
	if err != nil {
		return fmt.Errorf("cannot generate otp: %w", err)
	}
	otpHash := s.HashToken(otp)
	expiresAt := time.Now().Add(otpValidityDuration)

	// ลบแถว OTP เก่าที่ใช้แล้วหรือหมดอายุแล้วเพื่อไม่ให้ตารางโตไม่สิ้นสุด
	if _, err := tx.ExecContext(ctx,
		`DELETE FROM password_reset_otps WHERE user_id = $1 AND (used_at IS NOT NULL OR expires_at < NOW())`,
		userID,
	); err != nil {
		return fmt.Errorf("cleanup old otps: %w", err)
	}

	if _, err := tx.ExecContext(ctx,
		`UPDATE password_reset_otps SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL`,
		userID,
	); err != nil {
		return fmt.Errorf("invalidate old otps: %w", err)
	}

	var otpID string
	if err := tx.QueryRowContext(ctx,
		`INSERT INTO password_reset_otps (user_id, otp_hash, expires_at)
		 VALUES ($1, $2, $3) RETURNING id`,
		userID, otpHash, expiresAt,
	).Scan(&otpID); err != nil {
		return fmt.Errorf("insert otp: %w", err)
	}

	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit otp: %w", err)
	}

	if err := s.mailer.SendPasswordResetOTP(userEmail, otp); err != nil {
		// ถ้าส่งเมลไม่สำเร็จ ให้ยกเลิก OTP ที่เพิ่งสร้างเพื่อให้ผู้ใช้ลองใหม่ได้ทันที
		_, _ = s.db.ExecContext(ctx, `DELETE FROM password_reset_otps WHERE id = $1`, otpID)
		return fmt.Errorf("cannot send otp email: %w", err)
	}

	return nil
}

// VerifyResetOTP ตรวจสอบ OTP 6 หลัก แล้วคืนค่า resetToken สำหรับขั้นตอนตั้งรหัสผ่านใหม่
func (s *AuthService) VerifyResetOTP(ctx context.Context, email, otp string) (string, error) {
	cleanEmail := strings.TrimSpace(email)
	var userID string
	var isActive bool
	err := s.db.QueryRowContext(ctx,
		`SELECT id, is_active FROM users WHERE LOWER(email) = LOWER($1)`,
		cleanEmail,
	).Scan(&userID, &isActive)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return "", ErrInvalidOTP
		}
		return "", fmt.Errorf("cannot query user by email: %w", err)
	}
	if !isActive {
		return "", ErrAccountDeactivated
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return "", fmt.Errorf("begin verify otp tx: %w", err)
	}
	defer tx.Rollback()

	var otpID, otpHash string
	var attempts int
	var expiresAt time.Time
	err = tx.QueryRowContext(ctx,
		`SELECT id, otp_hash, attempts, expires_at
		 FROM password_reset_otps
		 WHERE user_id = $1 AND used_at IS NULL AND verified_at IS NULL
		 ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
		userID,
	).Scan(&otpID, &otpHash, &attempts, &expiresAt)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return "", ErrInvalidOTP
		}
		return "", fmt.Errorf("cannot query otp: %w", err)
	}

	if time.Now().After(expiresAt) {
		return "", ErrOTPExpired
	}
	if attempts >= maxOTPAttempts {
		_, _ = tx.ExecContext(ctx, `UPDATE password_reset_otps SET used_at = NOW() WHERE id = $1`, otpID)
		_ = tx.Commit()
		return "", ErrTooManyOTPAttempts
	}

	candidateHash := s.HashToken(strings.TrimSpace(otp))
	if subtle.ConstantTimeCompare([]byte(candidateHash), []byte(otpHash)) != 1 {
		nextAttempts := attempts + 1
		if nextAttempts >= maxOTPAttempts {
			_, _ = tx.ExecContext(ctx,
				`UPDATE password_reset_otps SET attempts = $1, used_at = NOW() WHERE id = $2`,
				nextAttempts, otpID,
			)
			_ = tx.Commit()
			return "", ErrTooManyOTPAttempts
		}
		_, _ = tx.ExecContext(ctx,
			`UPDATE password_reset_otps SET attempts = $1 WHERE id = $2`,
			nextAttempts, otpID,
		)
		_ = tx.Commit()
		return "", ErrInvalidOTP
	}

	resetToken := uuid.New().String()
	resetTokenHash := s.HashToken(resetToken)
	resetExpiresAt := time.Now().Add(resetTokenValidityDuration)

	res, err := tx.ExecContext(ctx,
		`UPDATE password_reset_otps
		 SET verified_at = NOW(), reset_token_hash = $1, expires_at = $2
		 WHERE id = $3 AND verified_at IS NULL AND used_at IS NULL`,
		resetTokenHash, resetExpiresAt, otpID,
	)
	if err != nil {
		return "", fmt.Errorf("cannot mark otp verified: %w", err)
	}
	if affected, _ := res.RowsAffected(); affected == 0 {
		return "", ErrInvalidOTP
	}
	if err := tx.Commit(); err != nil {
		return "", fmt.Errorf("commit otp verification: %w", err)
	}

	return resetToken, nil
}

// ResetPassword ตั้งรหัสผ่านใหม่โดยใช้ resetToken ที่ผ่านการยืนยัน OTP แล้ว
func (s *AuthService) ResetPassword(ctx context.Context, resetToken, newPassword string) error {
	tokenHash := s.HashToken(strings.TrimSpace(resetToken))

	var otpID, userID string
	var expiresAt time.Time
	var isActive bool
	err := s.db.QueryRowContext(ctx,
		`SELECT p.id, p.user_id, p.expires_at, u.is_active
		 FROM password_reset_otps p
		 JOIN users u ON p.user_id = u.id
		 WHERE p.reset_token_hash = $1 AND p.verified_at IS NOT NULL AND p.used_at IS NULL`,
		tokenHash,
	).Scan(&otpID, &userID, &expiresAt, &isActive)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return ErrInvalidResetToken
		}
		return fmt.Errorf("cannot query reset token: %w", err)
	}
	if !isActive {
		return ErrAccountDeactivated
	}
	if time.Now().After(expiresAt) {
		return ErrResetTokenExpired
	}

	newHash, err := bcrypt.GenerateFromPassword([]byte(newPassword), bcrypt.DefaultCost)
	if err != nil {
		return fmt.Errorf("cannot hash password: %w", err)
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin reset password tx: %w", err)
	}
	defer tx.Rollback()

	res, err := tx.ExecContext(ctx,
		`UPDATE password_reset_otps SET used_at = NOW() WHERE id = $1 AND used_at IS NULL`,
		otpID,
	)
	if err != nil {
		return fmt.Errorf("mark reset token used: %w", err)
	}
	if affected, _ := res.RowsAffected(); affected == 0 {
		return ErrInvalidResetToken
	}

	if _, err := tx.ExecContext(ctx,
		`UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2`,
		string(newHash), userID,
	); err != nil {
		return fmt.Errorf("update user password: %w", err)
	}

	// ยกเลิก refresh token เก่าทั้งหมดหลังรีเซ็ตรหัสผ่าน
	if _, err := tx.ExecContext(ctx,
		`DELETE FROM refresh_tokens WHERE user_id = $1`,
		userID,
	); err != nil {
		return fmt.Errorf("revoke refresh tokens: %w", err)
	}

	return tx.Commit()
}

func generateOTPCode() (string, error) {
	n, err := rand.Int(rand.Reader, big.NewInt(1000000))
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("%06d", n.Int64()), nil
}
