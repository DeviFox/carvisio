package config

import "testing"

func TestLoadSMTPFrom(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://localhost/carfolio")
	t.Setenv("APP_URL", "http://localhost:3017")
	t.Setenv("SMTP_HOST", "smtp.example.com")
	t.Setenv("SMTP_PORT", "465")
	t.Setenv("SMTP_USER", "login@example.com")
	t.Setenv("SMTP_PASS", "app-password")

	t.Run("empty uses login", func(t *testing.T) {
		t.Setenv("SMTP_FROM", "")
		cfg, err := Load()
		if err != nil {
			t.Fatal(err)
		}
		if cfg.SMTPFrom != cfg.SMTPUser {
			t.Errorf("SMTPFrom = %q, want %q", cfg.SMTPFrom, cfg.SMTPUser)
		}
	})

	t.Run("explicit sender is preserved", func(t *testing.T) {
		const sender = "noreply@example.com"
		t.Setenv("SMTP_FROM", sender)
		cfg, err := Load()
		if err != nil {
			t.Fatal(err)
		}
		if cfg.SMTPFrom != sender {
			t.Errorf("SMTPFrom = %q, want %q", cfg.SMTPFrom, sender)
		}
	})
}
