// services/mailer: ส่งอีเมลแจ้งรหัส OTP สำหรับรีเซ็ตรหัสผ่านผ่าน SMTP
package services

import (
	"crypto/tls"
	"fmt"
	"log"
	"net"
	"net/mail"
	"net/smtp"
	"strings"
	"time"

	"ai-dashcam-patrol/backend/internal/config"
)

const smtpTimeout = 10 * time.Second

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
			"This code will expire in 5 minutes. If you did not request a password reset, please ignore this email.\r\n",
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
	if err := sendMailWithTimeout(addr, m.host, auth, envelopeFrom, cleanTo, []byte(msg), smtpTimeout); err != nil {
		return fmt.Errorf("send otp email: %w", err)
	}
	return nil
}

func sendMailWithTimeout(addr, host string, auth smtp.Auth, from, to string, msg []byte, timeout time.Duration) error {
	conn, err := net.DialTimeout("tcp", addr, timeout)
	if err != nil {
		return err
	}
	_ = conn.SetDeadline(time.Now().Add(timeout))

	client, err := smtp.NewClient(conn, host)
	if err != nil {
		_ = conn.Close()
		return err
	}
	defer client.Close()

	if ok, _ := client.Extension("STARTTLS"); ok {
		if err := client.StartTLS(&tls.Config{ServerName: host, MinVersion: tls.VersionTLS12}); err != nil {
			return err
		}
	}
	if auth != nil {
		if ok, _ := client.Extension("AUTH"); ok {
			if err := client.Auth(auth); err != nil {
				return err
			}
		}
	}
	if err := client.Mail(from); err != nil {
		return err
	}
	if err := client.Rcpt(to); err != nil {
		return err
	}
	w, err := client.Data()
	if err != nil {
		return err
	}
	if _, err := w.Write(msg); err != nil {
		_ = w.Close()
		return err
	}
	if err := w.Close(); err != nil {
		return err
	}
	return client.Quit()
}

func sanitizeHeader(v string) string {
	return strings.NewReplacer("\r", "", "\n", "").Replace(strings.TrimSpace(v))
}
