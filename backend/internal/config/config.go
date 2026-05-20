package config

import (
	"errors"
	"os"
	"strconv"
	"strings"
	"time"
)

const DefaultSecretKey = "change_me_to_a_random_64_character_hex_string_in_production"

type Config struct {
	Environment string
	LogLevel    string
	Port        int

	DatabaseURL string
	RedisURL    string

	SecretKey                 string
	AccessTokenExpiry         time.Duration
	RefreshTokenExpiryDays    int
	Algorithm                 string

	MinioEndpoint   string
	MinioAccessKey  string
	MinioSecretKey  string
	MinioBucketName string
	MinioUseSSL     bool

	OllamaBaseURL       string
	OllamaDefaultModel  string
	OllamaCodeModel     string
	OllamaFastModel     string
	OllamaEmbeddingModel string

	ClaudeCodeEnabled    bool
	ClaudeCodeBinaryPath string
	ClaudeCodeProjectDir string
	ClaudeCodeMaxTurnMs  int

	ChromaHost string
	ChromaPort int

	SMTPHost     string
	SMTPPort     int
	SMTPUser     string
	SMTPPassword string
	SMTPFrom     string
	SMTPEnabled  bool

	WhisperBinaryPath string
	WhisperModelPath  string

	GoogleClientID     string
	GoogleClientSecret string
	GoogleRedirectURL  string

	AllowedOrigins  []string
	MaxUploadSizeMB int
}

func Load() *Config {
	return &Config{
		Environment: envOrDefault("ENVIRONMENT", "development"),
		LogLevel:    envOrDefault("LOG_LEVEL", "debug"),
		Port:        envIntOrDefault("PORT", 8000),

		DatabaseURL: envOrDefault("DATABASE_URL", "postgres://nexus:nexus_secret@127.0.0.1:5433/nexusos?sslmode=disable"),
		RedisURL:    envOrDefault("REDIS_URL", "redis://localhost:6379/0"),

		SecretKey:              envOrDefault("SECRET_KEY", DefaultSecretKey),
		AccessTokenExpiry:      time.Duration(envIntOrDefault("ACCESS_TOKEN_EXPIRE_MINUTES", 15)) * time.Minute,
		RefreshTokenExpiryDays: envIntOrDefault("REFRESH_TOKEN_EXPIRE_DAYS", 30),
		Algorithm:              "HS256",

		MinioEndpoint:   envOrDefault("MINIO_ENDPOINT", "localhost:9000"),
		MinioAccessKey:  envOrDefault("MINIO_ACCESS_KEY", "nexus_minio"),
		MinioSecretKey:  envOrDefault("MINIO_SECRET_KEY", "nexus_minio_secret"),
		MinioBucketName: envOrDefault("MINIO_BUCKET_NAME", "nexusos-files"),
		MinioUseSSL:     envBoolOrDefault("MINIO_USE_SSL", false),

		OllamaBaseURL:        envOrDefault("OLLAMA_BASE_URL", "http://localhost:11434"),
		OllamaDefaultModel:   envOrDefault("OLLAMA_DEFAULT_MODEL", "gemma3:4b-it-qat"),
		OllamaCodeModel:      envOrDefault("OLLAMA_CODE_MODEL", "deepseek-coder:6.7b"),
		OllamaFastModel:      envOrDefault("OLLAMA_FAST_MODEL", "phi3:mini"),
		OllamaEmbeddingModel: envOrDefault("OLLAMA_EMBEDDING_MODEL", "nomic-embed-text"),

		ClaudeCodeEnabled:    envBoolOrDefault("CLAUDE_CODE_ENABLED", true),
		ClaudeCodeBinaryPath: envOrDefault("CLAUDE_CODE_BINARY", "claude"),
		ClaudeCodeProjectDir: envOrDefault("CLAUDE_CODE_PROJECT_DIR", "."),
		ClaudeCodeMaxTurnMs:  envIntOrDefault("CLAUDE_CODE_MAX_TURN_MS", 120000),

		ChromaHost: envOrDefault("CHROMA_HOST", "localhost"),
		ChromaPort: envIntOrDefault("CHROMA_PORT", 8001),

		SMTPHost:     envOrDefault("SMTP_HOST", "localhost"),
		SMTPPort:     envIntOrDefault("SMTP_PORT", 1025),
		SMTPUser:     envOrDefault("SMTP_USER", ""),
		SMTPPassword: envOrDefault("SMTP_PASSWORD", ""),
		SMTPFrom:     envOrDefault("SMTP_FROM", "noreply@nexusos.local"),
		SMTPEnabled:  envBoolOrDefault("SMTP_ENABLED", true),

		WhisperBinaryPath: envOrDefault("WHISPER_BINARY_PATH", "whisper-cli"),
		WhisperModelPath:  envOrDefault("WHISPER_MODEL_PATH", "models/ggml-base.en.bin"),

		GoogleClientID:     envOrDefault("GOOGLE_CLIENT_ID", ""),
		GoogleClientSecret: envOrDefault("GOOGLE_CLIENT_SECRET", ""),
		GoogleRedirectURL:  envOrDefault("GOOGLE_REDIRECT_URL", "http://localhost:8000/api/v1/auth/google-calendar/callback"),

		AllowedOrigins:  parseCSV(envOrDefault("ALLOWED_ORIGINS", "http://localhost:3000")),
		MaxUploadSizeMB: envIntOrDefault("MAX_UPLOAD_SIZE_MB", 50),
	}
}

func (c *Config) IsDevelopment() bool { return c.Environment == "development" }
func (c *Config) IsProduction() bool  { return c.Environment == "production" }
func (c *Config) MaxUploadBytes() int64 { return int64(c.MaxUploadSizeMB) * 1024 * 1024 }

// Validate checks security-critical configuration before starting the server.
func (c *Config) Validate() error {
	if c.Port <= 0 || c.Port > 65535 {
		return errors.New("PORT must be between 1 and 65535")
	}
	if c.IsProduction() {
		if c.SecretKey == "" || c.SecretKey == DefaultSecretKey {
			return errors.New("SECRET_KEY must be explicitly set to a strong random value in production")
		}
		if len(c.SecretKey) < 32 {
			return errors.New("SECRET_KEY must be at least 32 characters in production")
		}
	}
	return nil
}

func parseCSV(raw string) []string {
	parts := strings.Split(raw, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		if trimmed := strings.TrimSpace(p); trimmed != "" {
			out = append(out, trimmed)
		}
	}
	return out
}

func envOrDefault(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func envIntOrDefault(key string, fallback int) int {
	if v := os.Getenv(key); v != "" {
		if n, err := strconv.Atoi(v); err == nil {
			return n
		}
	}
	return fallback
}

func envBoolOrDefault(key string, fallback bool) bool {
	if v := os.Getenv(key); v != "" {
		if b, err := strconv.ParseBool(v); err == nil {
			return b
		}
	}
	return fallback
}
