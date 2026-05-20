package auth

import (
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/nexusos/backend/internal/config"
)

func TestHashAndCheckPassword(t *testing.T) {
	password := "Sup3rS3cret!Pass"

	hash, err := HashPassword(password)
	if err != nil {
		t.Fatalf("HashPassword returned error: %v", err)
	}
	if hash == "" || hash == password {
		t.Fatalf("expected non-empty bcrypt hash distinct from plaintext")
	}
	if !CheckPassword(password, hash) {
		t.Fatalf("expected CheckPassword to succeed for matching password")
	}
	if CheckPassword("wrong-password", hash) {
		t.Fatalf("expected CheckPassword to fail for non-matching password")
	}
	if CheckPassword(password, "not-a-valid-hash") {
		t.Fatalf("expected CheckPassword to fail for malformed hash")
	}
}

func TestJWTGenerateAndValidate(t *testing.T) {
	cfg := &config.Config{
		SecretKey:         "0123456789abcdef0123456789abcdef0123456789abcdef",
		AccessTokenExpiry: 15 * time.Minute,
	}
	svc := NewJWTService(cfg)
	userID := uuid.New()
	email := "maya@chen.dev"

	token, err := svc.GenerateAccessToken(userID, email)
	if err != nil {
		t.Fatalf("GenerateAccessToken failed: %v", err)
	}

	claims, err := svc.ValidateToken(token)
	if err != nil {
		t.Fatalf("ValidateToken failed: %v", err)
	}
	if claims.UserID != userID {
		t.Fatalf("expected UserID %s, got %s", userID, claims.UserID)
	}
	if claims.Email != email {
		t.Fatalf("expected Email %q, got %q", email, claims.Email)
	}
	if claims.Issuer != "nexusos" {
		t.Fatalf("expected Issuer nexusos, got %q", claims.Issuer)
	}
	if claims.Subject != userID.String() {
		t.Fatalf("expected Subject %s, got %s", userID.String(), claims.Subject)
	}
}

func TestJWTExpiredToken(t *testing.T) {
	cfg := &config.Config{
		SecretKey:         "0123456789abcdef0123456789abcdef0123456789abcdef",
		AccessTokenExpiry: -1 * time.Minute,
	}
	svc := NewJWTService(cfg)

	token, err := svc.GenerateAccessToken(uuid.New(), "expired@nexus.dev")
	if err != nil {
		t.Fatalf("GenerateAccessToken failed: %v", err)
	}

	_, err = svc.ValidateToken(token)
	if !errors.Is(err, ErrTokenExpired) {
		t.Fatalf("expected ErrTokenExpired, got %v", err)
	}
}

func TestJWTWrongSecretAndMalformed(t *testing.T) {
	issuer := NewJWTService(&config.Config{
		SecretKey:         "secret-key-one-0123456789abcdef0123456789",
		AccessTokenExpiry: 15 * time.Minute,
	})
	verifier := NewJWTService(&config.Config{
		SecretKey:         "secret-key-two-fedcba9876543210fedcba9876",
		AccessTokenExpiry: 15 * time.Minute,
	})

	token, err := issuer.GenerateAccessToken(uuid.New(), "maya@chen.dev")
	if err != nil {
		t.Fatalf("GenerateAccessToken failed: %v", err)
	}

	if _, err := verifier.ValidateToken(token); !errors.Is(err, ErrInvalidToken) {
		t.Fatalf("expected ErrInvalidToken for wrong secret, got %v", err)
	}

	if _, err := verifier.ValidateToken("not.a.jwt"); !errors.Is(err, ErrInvalidToken) {
		t.Fatalf("expected ErrInvalidToken for malformed token, got %v", err)
	}
}
