package services

import (
	"context"
	"database/sql"
	"database/sql/driver"
	"errors"
	"io"
	"strings"
	"sync"
	"testing"
	"time"

	"golang.org/x/crypto/bcrypt"

	"ai-dashcam-patrol/backend/internal/config"
)

type spyMailer struct {
	sentTo  string
	sentOTP string
	err     error
}

func (m *spyMailer) SendPasswordResetOTP(toEmail, otp string) error {
	m.sentTo = toEmail
	m.sentOTP = otp
	return m.err
}

type fakeUserRow struct {
	id           string
	email        string
	passwordHash string
	isActive     bool
}

type fakeOTPRow struct {
	id             string
	userID         string
	otpHash        string
	resetTokenHash string
	attempts       int
	expiresAt      time.Time
	verifiedAt     *time.Time
	usedAt         *time.Time
	createdAt      time.Time
}

type fakeResetState struct {
	mu            sync.Mutex
	users         map[string]*fakeUserRow
	otps          []*fakeOTPRow
	refreshTokens map[string]int
	nextOTPSeq    int
}

func newFakeResetDB(state *fakeResetState) *sql.DB {
	return sql.OpenDB(&fakeResetConnector{state: state})
}

type fakeResetConnector struct{ state *fakeResetState }

func (c *fakeResetConnector) Connect(context.Context) (driver.Conn, error) {
	return &fakeResetConn{state: c.state}, nil
}
func (c *fakeResetConnector) Driver() driver.Driver { return nil }

type fakeResetConn struct{ state *fakeResetConnStateAlias }
type fakeResetConnStateAlias = fakeResetState

func (c *fakeResetConn) Prepare(string) (driver.Stmt, error) { return nil, errors.New("not implemented") }
func (c *fakeResetConn) Close() error                        { return nil }
func (c *fakeResetConn) Begin() (driver.Tx, error)           { return &fakeResetTx{}, nil }
func (c *fakeResetConn) BeginTx(context.Context, driver.TxOptions) (driver.Tx, error) {
	return &fakeResetTx{}, nil
}

type fakeResetTx struct{}

func (t *fakeResetTx) Commit() error   { return nil }
func (t *fakeResetTx) Rollback() error { return nil }

func (c *fakeResetConn) QueryContext(_ context.Context, query string, args []driver.NamedValue) (driver.Rows, error) {
	c.state.mu.Lock()
	defer c.state.mu.Unlock()

	q := strings.Join(strings.Fields(query), " ")

	switch {
	case strings.Contains(q, "SELECT id, email, is_active FROM users WHERE LOWER(email) = LOWER($1)"):
		email := strings.ToLower(args[0].Value.(string))
		for _, u := range c.state.users {
			if strings.ToLower(u.email) == email {
				return newSliceRows([]string{"id", "email", "is_active"}, [][]driver.Value{{u.id, u.email, u.isActive}}), nil
			}
		}
		return newSliceRows([]string{"id", "email", "is_active"}, nil), nil

	case strings.Contains(q, "SELECT id, is_active FROM users WHERE LOWER(email) = LOWER($1)"):
		email := strings.ToLower(args[0].Value.(string))
		for _, u := range c.state.users {
			if strings.ToLower(u.email) == email {
				return newSliceRows([]string{"id", "is_active"}, [][]driver.Value{{u.id, u.isActive}}), nil
			}
		}
		return newSliceRows([]string{"id", "is_active"}, nil), nil

	case strings.Contains(q, "SELECT created_at FROM password_reset_otps"):
		userID := args[0].Value.(string)
		for i := len(c.state.otps) - 1; i >= 0; i-- {
			o := c.state.otps[i]
			if o.userID == userID && o.usedAt == nil {
				return newSliceRows([]string{"created_at"}, [][]driver.Value{{o.createdAt}}), nil
			}
		}
		return newSliceRows([]string{"created_at"}, nil), nil

	case strings.Contains(q, "INSERT INTO password_reset_otps"):
		c.state.nextOTPSeq++
		id := "otp-" + string(rune('0'+c.state.nextOTPSeq))
		c.state.otps = append(c.state.otps, &fakeOTPRow{
			id:        id,
			userID:    args[0].Value.(string),
			otpHash:   args[1].Value.(string),
			expiresAt: args[2].Value.(time.Time),
			createdAt: time.Now(),
		})
		return newSliceRows([]string{"id"}, [][]driver.Value{{id}}), nil

	case strings.Contains(q, "SELECT id, otp_hash, attempts, expires_at FROM password_reset_otps"):
		userID := args[0].Value.(string)
		for i := len(c.state.otps) - 1; i >= 0; i-- {
			o := c.state.otps[i]
			if o.userID == userID && o.usedAt == nil && o.verifiedAt == nil {
				return newSliceRows([]string{"id", "otp_hash", "attempts", "expires_at"}, [][]driver.Value{{o.id, o.otpHash, int64(o.attempts), o.expiresAt}}), nil
			}
		}
		return newSliceRows([]string{"id", "otp_hash", "attempts", "expires_at"}, nil), nil

	case strings.Contains(q, "SELECT p.id, p.user_id, p.expires_at, u.is_active FROM password_reset_otps p"):
		tokenHash := args[0].Value.(string)
		for i := len(c.state.otps) - 1; i >= 0; i-- {
			o := c.state.otps[i]
			if o.resetTokenHash == tokenHash && o.verifiedAt != nil && o.usedAt == nil {
				u := c.state.users[o.userID]
				return newSliceRows([]string{"id", "user_id", "expires_at", "is_active"}, [][]driver.Value{{o.id, o.userID, o.expiresAt, u.isActive}}), nil
			}
		}
		return newSliceRows([]string{"id", "user_id", "expires_at", "is_active"}, nil), nil
	}

	return nil, errors.New("unexpected query: " + q)
}

func (c *fakeResetConn) ExecContext(_ context.Context, query string, args []driver.NamedValue) (driver.Result, error) {
	c.state.mu.Lock()
	defer c.state.mu.Unlock()

	q := strings.Join(strings.Fields(query), " ")
	now := time.Now()

	switch {
	case strings.Contains(q, "DELETE FROM password_reset_otps WHERE user_id = $1"):
		userID := args[0].Value.(string)
		kept := c.state.otps[:0]
		var removed int64
		for _, o := range c.state.otps {
			if o.userID == userID && (o.usedAt != nil || o.expiresAt.Before(now)) {
				removed++
				continue
			}
			kept = append(kept, o)
		}
		c.state.otps = kept
		return driver.RowsAffected(removed), nil

	case strings.Contains(q, "DELETE FROM password_reset_otps WHERE id = $1"):
		id := args[0].Value.(string)
		kept := c.state.otps[:0]
		var removed int64
		for _, o := range c.state.otps {
			if o.id == id {
				removed++
				continue
			}
			kept = append(kept, o)
		}
		c.state.otps = kept
		return driver.RowsAffected(removed), nil

	case strings.Contains(q, "UPDATE password_reset_otps SET used_at = NOW() WHERE user_id = $1"):
		userID := args[0].Value.(string)
		var count int64
		for _, o := range c.state.otps {
			if o.userID == userID && o.usedAt == nil {
				o.usedAt = &now
				count++
			}
		}
		return driver.RowsAffected(count), nil

	case strings.Contains(q, "UPDATE password_reset_otps SET attempts = $1, used_at = NOW() WHERE id = $2"):
		attempts := int(args[0].Value.(int64))
		id := args[1].Value.(string)
		for _, o := range c.state.otps {
			if o.id == id {
				o.attempts = attempts
				o.usedAt = &now
				return driver.RowsAffected(1), nil
			}
		}
		return driver.RowsAffected(0), nil

	case strings.Contains(q, "UPDATE password_reset_otps SET attempts = $1 WHERE id = $2"):
		attempts := int(args[0].Value.(int64))
		id := args[1].Value.(string)
		for _, o := range c.state.otps {
			if o.id == id {
				o.attempts = attempts
				return driver.RowsAffected(1), nil
			}
		}
		return driver.RowsAffected(0), nil

	case strings.Contains(q, "UPDATE password_reset_otps SET verified_at = NOW(), reset_token_hash = $1, expires_at = $2 WHERE id = $3"):
		tokenHash := args[0].Value.(string)
		expiresAt := args[1].Value.(time.Time)
		id := args[2].Value.(string)
		for _, o := range c.state.otps {
			if o.id == id && o.verifiedAt == nil && o.usedAt == nil {
				o.verifiedAt = &now
				o.resetTokenHash = tokenHash
				o.expiresAt = expiresAt
				return driver.RowsAffected(1), nil
			}
		}
		return driver.RowsAffected(0), nil

	case strings.Contains(q, "UPDATE password_reset_otps SET used_at = NOW() WHERE id = $1"):
		id := args[0].Value.(string)
		for _, o := range c.state.otps {
			if o.id == id && o.usedAt == nil {
				o.usedAt = &now
				return driver.RowsAffected(1), nil
			}
		}
		return driver.RowsAffected(0), nil

	case strings.Contains(q, "UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2"):
		hash := args[0].Value.(string)
		userID := args[1].Value.(string)
		if u, ok := c.state.users[userID]; ok {
			u.passwordHash = hash
			return driver.RowsAffected(1), nil
		}
		return driver.RowsAffected(0), nil

	case strings.Contains(q, "DELETE FROM refresh_tokens WHERE user_id = $1"):
		userID := args[0].Value.(string)
		delete(c.state.refreshTokens, userID)
		return driver.RowsAffected(1), nil
	}

	return nil, errors.New("unexpected exec: " + q)
}

type sliceRows struct {
	cols []string
	data [][]driver.Value
	idx  int
}

func newSliceRows(cols []string, data [][]driver.Value) *sliceRows {
	return &sliceRows{cols: cols, data: data}
}

func (r *sliceRows) Columns() []string { return r.cols }
func (r *sliceRows) Close() error      { return nil }
func (r *sliceRows) Next(dest []driver.Value) error {
	if r.idx >= len(r.data) {
		return io.EOF
	}
	copy(dest, r.data[r.idx])
	r.idx++
	return nil
}

func TestPasswordResetFlow_HappyPathAndSingleUse(t *testing.T) {
	state := &fakeResetState{
		users: map[string]*fakeUserRow{
			"u-1": {id: "u-1", email: "Alice@Example.com", passwordHash: "old-hash", isActive: true},
		},
		refreshTokens: map[string]int{"u-1": 2},
	}
	mailer := &spyMailer{}
	svc := NewAuthService(newFakeResetDB(state), &config.Config{JWTSecret: testJWTSecret}, mailer)
	ctx := context.Background()

	if err := svc.ForgotPassword(ctx, "alice@example.com"); err != nil {
		t.Fatalf("ForgotPassword failed: %v", err)
	}
	if mailer.sentTo != "Alice@Example.com" || len(mailer.sentOTP) != 6 {
		t.Fatalf("unexpected mailer call: to=%q otp=%q", mailer.sentTo, mailer.sentOTP)
	}

	// Second request within 60s should hit cooldown.
	if err := svc.ForgotPassword(ctx, "alice@example.com"); !errors.Is(err, ErrOTPTooSoon) {
		t.Fatalf("expected ErrOTPTooSoon, got %v", err)
	}

	resetToken, err := svc.VerifyResetOTP(ctx, "alice@example.com", mailer.sentOTP)
	if err != nil || resetToken == "" {
		t.Fatalf("VerifyResetOTP failed: token=%q err=%v", resetToken, err)
	}

	if err := svc.ResetPassword(ctx, resetToken, "NewSecurePass123!"); err != nil {
		t.Fatalf("ResetPassword failed: %v", err)
	}

	if err := bcrypt.CompareHashAndPassword([]byte(state.users["u-1"].passwordHash), []byte("NewSecurePass123!")); err != nil {
		t.Fatalf("password hash was not updated: %v", err)
	}
	if state.refreshTokens["u-1"] != 0 {
		t.Fatalf("expected refresh tokens to be revoked, got %d", state.refreshTokens["u-1"])
	}

	// Reusing the same resetToken must fail.
	if err := svc.ResetPassword(ctx, resetToken, "AnotherPass123!"); !errors.Is(err, ErrInvalidResetToken) {
		t.Fatalf("expected ErrInvalidResetToken on reuse, got %v", err)
	}
}

func TestVerifyResetOTP_LocksAfterFiveWrongAttempts(t *testing.T) {
	state := &fakeResetState{
		users: map[string]*fakeUserRow{
			"u-1": {id: "u-1", email: "alice@example.com", passwordHash: "old-hash", isActive: true},
		},
	}
	mailer := &spyMailer{}
	svc := NewAuthService(newFakeResetDB(state), &config.Config{JWTSecret: testJWTSecret}, mailer)
	ctx := context.Background()

	if err := svc.ForgotPassword(ctx, "alice@example.com"); err != nil {
		t.Fatalf("ForgotPassword failed: %v", err)
	}

	wrongOTP := "000000"
	if mailer.sentOTP == wrongOTP {
		wrongOTP = "999999"
	}

	for i := 1; i <= 4; i++ {
		if _, err := svc.VerifyResetOTP(ctx, "alice@example.com", wrongOTP); !errors.Is(err, ErrInvalidOTP) {
			t.Fatalf("attempt %d: expected ErrInvalidOTP, got %v", i, err)
		}
	}
	if _, err := svc.VerifyResetOTP(ctx, "alice@example.com", wrongOTP); !errors.Is(err, ErrTooManyOTPAttempts) {
		t.Fatalf("attempt 5: expected ErrTooManyOTPAttempts, got %v", err)
	}

	// Even the real OTP should no longer work once locked out.
	if _, err := svc.VerifyResetOTP(ctx, "alice@example.com", mailer.sentOTP); !errors.Is(err, ErrInvalidOTP) {
		t.Fatalf("expected ErrInvalidOTP after lockout, got %v", err)
	}
}

func TestVerifyResetOTP_RejectsExpiredOTP(t *testing.T) {
	state := &fakeResetState{
		users: map[string]*fakeUserRow{
			"u-1": {id: "u-1", email: "alice@example.com", passwordHash: "old-hash", isActive: true},
		},
	}
	mailer := &spyMailer{}
	svc := NewAuthService(newFakeResetDB(state), &config.Config{JWTSecret: testJWTSecret}, mailer)
	ctx := context.Background()

	if err := svc.ForgotPassword(ctx, "alice@example.com"); err != nil {
		t.Fatalf("ForgotPassword failed: %v", err)
	}
	state.otps[0].expiresAt = time.Now().Add(-time.Minute)

	if _, err := svc.VerifyResetOTP(ctx, "alice@example.com", mailer.sentOTP); !errors.Is(err, ErrOTPExpired) {
		t.Fatalf("expected ErrOTPExpired, got %v", err)
	}
}
