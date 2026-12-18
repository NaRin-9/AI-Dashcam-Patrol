package services

import (
	"strings"
	"testing"

	"ai-dashcam-patrol/backend/internal/config"
)

func TestGenerateOTPCode_SixDigits(t *testing.T) {
	for i := 0; i < 20; i++ {
		code, err := generateOTPCode()
		if err != nil {
			t.Fatalf("generateOTPCode failed: %v", err)
		}
		if len(code) != 6 {
			t.Fatalf("expected 6 digits, got %q", code)
		}
		for _, ch := range code {
			if ch < '0' || ch > '9' {
				t.Fatalf("expected numeric digit in %q", code)
			}
		}
	}
}

func TestSMTPMailer_DevFallbackWithoutHost(t *testing.T) {
	mailer := NewSMTPMailer(&config.Config{})
	if err := mailer.SendPasswordResetOTP("user@example.com", "123456"); err != nil {
		t.Fatalf("expected dev fallback to succeed without SMTP_HOST, got: %v", err)
	}
}

func TestSMTPMailer_RequiresCredentialsWhenHostSet(t *testing.T) {
	mailer := NewSMTPMailer(&config.Config{
		SMTPHost: "smtp.gmail.com",
		SMTPPort: "587",
	})
	err := mailer.SendPasswordResetOTP("user@example.com", "123456")
	if err == nil || !strings.Contains(err.Error(), "SMTP_USER") {
		t.Fatalf("expected SMTP_USER error, got: %v", err)
	}
}
