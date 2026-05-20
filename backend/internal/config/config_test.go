package config

import (
	"testing"
	"time"
)

func TestLoadDefaults(t *testing.T) {
	t.Setenv("ENVIRONMENT", "")
	t.Setenv("PORT", "")
	t.Setenv("SECRET_KEY", "")
	t.Setenv("ACCESS_TOKEN_EXPIRE_MINUTES", "")
	t.Setenv("ALLOWED_ORIGINS", "")
	t.Setenv("MAX_UPLOAD_SIZE_MB", "")

	cfg := Load()

	if !cfg.IsDevelopment() || cfg.IsProduction() {
		t.Fatalf("expected default development environment, got %q", cfg.Environment)
	}
	if cfg.Port != 8000 {
		t.Fatalf("expected default port 8000, got %d", cfg.Port)
	}
	if cfg.AccessTokenExpiry != 15*time.Minute {
		t.Fatalf("expected 15m token expiry, got %v", cfg.AccessTokenExpiry)
	}
	if cfg.MaxUploadBytes() != 50*1024*1024 {
		t.Fatalf("expected 50MB max upload bytes, got %d", cfg.MaxUploadBytes())
	}
	if len(cfg.AllowedOrigins) != 1 || cfg.AllowedOrigins[0] != "http://localhost:3000" {
		t.Fatalf("unexpected default AllowedOrigins: %#v", cfg.AllowedOrigins)
	}
	if err := cfg.Validate(); err != nil {
		t.Fatalf("expected development defaults to validate, got %v", err)
	}
}

func TestLoadOverridesAndFallbacks(t *testing.T) {
	t.Setenv("ENVIRONMENT", "production")
	t.Setenv("PORT", "9090")
	t.Setenv("SECRET_KEY", "a-very-strong-random-production-secret-key-64-chars-long")
	t.Setenv("ACCESS_TOKEN_EXPIRE_MINUTES", "not-an-int")
	t.Setenv("MINIO_USE_SSL", "invalid-bool")
	t.Setenv("ALLOWED_ORIGINS", "https://app.nexus.dev, https://demo.nexus.dev")

	cfg := Load()

	if !cfg.IsProduction() {
		t.Fatalf("expected production environment")
	}
	if cfg.Port != 9090 {
		t.Fatalf("expected port 9090, got %d", cfg.Port)
	}
	if cfg.AccessTokenExpiry != 15*time.Minute {
		t.Fatalf("expected invalid int env to fall back to 15m, got %v", cfg.AccessTokenExpiry)
	}
	if cfg.MinioUseSSL {
		t.Fatalf("expected invalid bool env to fall back to false")
	}
	if len(cfg.AllowedOrigins) != 2 || cfg.AllowedOrigins[1] != "https://demo.nexus.dev" {
		t.Fatalf("expected trimmed AllowedOrigins, got %#v", cfg.AllowedOrigins)
	}
	if err := cfg.Validate(); err != nil {
		t.Fatalf("expected valid production config, got %v", err)
	}
}

func TestValidateProductionSecretPolicy(t *testing.T) {
	cases := []struct {
		name      string
		cfg       Config
		wantError bool
	}{
		{
			name:      "default secret rejected in production",
			cfg:       Config{Environment: "production", Port: 8000, SecretKey: DefaultSecretKey},
			wantError: true,
		},
		{
			name:      "short secret rejected in production",
			cfg:       Config{Environment: "production", Port: 8000, SecretKey: "too-short"},
			wantError: true,
		},
		{
			name:      "invalid port rejected",
			cfg:       Config{Environment: "development", Port: 0, SecretKey: DefaultSecretKey},
			wantError: true,
		},
		{
			name:      "strong secret accepted in production",
			cfg:       Config{Environment: "production", Port: 8080, SecretKey: "0123456789abcdef0123456789abcdef"},
			wantError: false,
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			err := tc.cfg.Validate()
			if tc.wantError && err == nil {
				t.Fatalf("expected validation error, got nil")
			}
			if !tc.wantError && err != nil {
				t.Fatalf("expected no validation error, got %v", err)
			}
		})
	}
}
