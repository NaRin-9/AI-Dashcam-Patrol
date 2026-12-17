// services/mailer: ส่งอีเมลแจ้งรหัส OTP สำหรับรีเซ็ตรหัสผ่านผ่าน SMTP
package services

import (
	"fmt"
	"log"
	"net"
	"net/mail"
	"net/smtp"
	"strings"

	"ai-dashcam-patrol/backend/internal/config"
)

// MailSender ส่งอีเมลที่ระบบต้องใช้ (แยกเป็น interface เพื่อให้ง่ายต่อการทดสอบ)
type MailSender interface {
	SendPasswordResetOTP(toEmail, otp string) error
}

// SMTPMailer ส่งอีเมลผ่าน SMTP server (เช่น Gmail + App Password)
type SMTPMailer struct {
	host     string
	port     string
	user     string
	password string
	from     string
}

// NewSMTPMailer สร้าง SMTPMailer จาก Config
func NewSMTPMailer(cfg *config.Config) *SMTPMailer {
	if cfg == nil {
		return &SMTPMailer{}
	}
	return &SMTPMailer{
		host:     strings.TrimSpace(cfg.SMTPHost),
		port:     strings.TrimSpace(cfg.SMTPPort),
		user:     strings.TrimSpace(cfg.SMTPUser),
		password: cfg.SMTPPassword,
		from:     strings.TrimSpace(cfg.SMTPFrom),
	}
}

// SendPasswordResetOTP ส่งรหัส OTP 6 หลักไปยังอีเมลของผู้ใช้
// หากยังไม่ตั้งค่า SMTP_HOST จะพิมพ์ OTP ลง log แทนเพื่อให้ทดสอบช่วงพัฒนาได้
func (m *SMTPMailer) SendPasswordResetOTP(toEmail, otp string) error {
	cleanTo := sanitizeHeader(toEmail)
	if m.host == "" {
		log.Printf("[DEV] Password reset OTP for %s: %s", cleanTo, otp)
		return nil
	}

	if m.user == "" || m.password == "" {
		return fmt.Errorf("SMTP_USER and SMTP_PASSWORD must be configured when SMTP_HOST is set")
	}

	port := m.port
	if port == "" {
		port = "587"
	}

	fromHeader := sanitizeHeader(m.from)
	if fromHeader == "" {
		fromHeader = m.user
	}
	envelopeFrom := m.user
	if parsed, err := mail.ParseAddress(fromHeader); err == nil && parsed.Address != "" {
		envelopeFrom = parsed.Address
	}

	subject := "Password Reset Verification Code (OTP)"
	body := fmt.Sprintf(
		"Your verification code for AI Dashcam Patrol is: %s\r\n\r\n"+
			"This code will expire in 10 minutes. If you did not request a password reset, please ignore this email.\r\n",
		otp,
	)

	msg := strings.Join([]string{
		"From: " + fromHeader,
		"To: " + cleanTo,
		"Subject: " + subject,
		"MIME-Version: 1.0",
		"Content-Type: text/plain; charset=UTF-8",
		"",
		body,
	}, "\r\n")

	addr := net.JoinHostPort(m.host, port)
	auth := smtp.PlainAuth("", m.user, m.password, m.host)
	if err := smtp.SendMail(addr, auth, envelopeFrom, []string{cleanTo}, []byte(msg)); err != nil {
		return fmt.Errorf("send otp email: %w", err)
	}
	return nil
}

func sanitizeHeader(v string) string {
	return strings.NewReplacer("\r", "", "\n", "").Replace(strings.TrimSpace(v))
}
