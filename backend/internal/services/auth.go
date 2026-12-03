// services/auth: จัดการ authentication — register, login, refresh, logout
package services

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"golang.org/x/crypto/bcrypt"

	"ai-dashcam-patrol/backend/internal/config"
	"ai-dashcam-patrol/backend/internal/entities/auth"
	"ai-dashcam-patrol/backend/internal/entities/refreshtoken"
	"ai-dashcam-patrol/backend/internal/entities/user"
)

// AuthService จัดการ authentication ทั้งหมด
type AuthService struct {
	db  *sql.DB
	cfg *config.Config
}

// NewAuthService สร้าง AuthService ใหม่
func NewAuthService(db *sql.DB, cfg *config.Config) *AuthService {
	return &AuthService{db: db, cfg: cfg}
}

// Register ลงทะเบียนผู้ใช้ใหม่ ด้วย role เริ่มต้นเป็น user (role_id=1)
func (s *AuthService) Register(ctx context.Context, req auth.RegisterRequest) (*user.User, error) {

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
			return nil, "", false, fmt.Errorf("invalid credentials")
		}
		return nil, "", false, fmt.Errorf("cannot query user: %w", err)
	}

	if !usr.IsActive {
		return nil, "", false, fmt.Errorf("account is deactivated")
	}

	if err := bcrypt.CompareHashAndPassword([]byte(usr.PasswordHash), []byte(req.Password)); err != nil {
		return nil, "", false, fmt.Errorf("invalid credentials")
	}

	return s.issueSessionTokens(ctx, usr, req.RememberMe)
}

// RefreshToken ตรวจสอบ refresh token แล้วสร้าง pair ใหม่ (token rotation) โดยคงสถานะ rememberMe เดิม
func (s *AuthService) RefreshToken(ctx context.Context, rawToken string) (*auth.AuthResponse, string, bool, error) {
	tokenHash := s.HashToken(rawToken)

	var rt refreshtoken.RefreshToken
	err := s.db.QueryRowContext(ctx,
		`SELECT id, user_id, expires_at, remember_me FROM refresh_tokens WHERE token_hash = $1`,
		tokenHash,
	).Scan(&rt.ID, &rt.UserID, &rt.ExpiresAt, &rt.RememberMe)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, "", false, fmt.Errorf("invalid refresh token")
		}
		return nil, "", false, fmt.Errorf("cannot query refresh token: %w", err)
	}

	if time.Now().After(rt.ExpiresAt) {
		// ลบ token ที่หมดอายุ
		_, _ = s.db.ExecContext(ctx, `DELETE FROM refresh_tokens WHERE id = $1`, rt.ID)
		return nil, "", false, fmt.Errorf("refresh token expired")
	}

	// ลบ token เก่า (rotation)
	_, _ = s.db.ExecContext(ctx, `DELETE FROM refresh_tokens WHERE id = $1`, rt.ID)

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
		return nil, "", false, fmt.Errorf("account is deactivated")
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
