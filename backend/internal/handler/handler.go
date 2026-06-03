package handler

import (
	"log/slog"

	"github.com/jmoiron/sqlx"
	"github.com/minio/minio-go/v7"
	"github.com/redis/go-redis/v9"

	"github.com/nexusos/backend/internal/auth"
	"github.com/nexusos/backend/internal/claudecode"
	"github.com/nexusos/backend/internal/config"
	"github.com/nexusos/backend/internal/gcal"
	"github.com/nexusos/backend/internal/ollama"
	"github.com/nexusos/backend/internal/transcribe"
	"github.com/nexusos/backend/internal/ws"
)

type Handler struct {
	db          *sqlx.DB
	redis       *redis.Client
	minio       *minio.Client
	hub         *ws.Hub
	jwt         *auth.JWTService
	config      *config.Config
	logger      *slog.Logger
	ollama      *ollama.Client
	claude      *claudecode.Client
	transcriber *transcribe.Service
	gcal        *gcal.Service
}

func New(db *sqlx.DB, rdb *redis.Client, mc *minio.Client, hub *ws.Hub, jwt *auth.JWTService, cfg *config.Config, logger *slog.Logger) *Handler {
	var cc *claudecode.Client
	if cfg.ClaudeCodeEnabled {
		cc = claudecode.NewClient(cfg.ClaudeCodeBinaryPath, cfg.ClaudeCodeProjectDir, cfg.DatabaseURL, cfg.ClaudeCodeMaxTurnMs, logger)
	}
	h := &Handler{
		db:          db,
		redis:       rdb,
		minio:       mc,
		hub:         hub,
		jwt:         jwt,
		config:      cfg,
		logger:      logger,
		ollama:      ollama.NewClient(cfg.OllamaBaseURL),
		claude:      cc,
		transcriber: transcribe.NewService(cfg.WhisperBinaryPath, cfg.WhisperModelPath, logger),
		gcal:        gcal.NewService(cfg, db, logger),
	}
	if hub != nil && db != nil {
		hub.SetAuthorizer(h.authorizeWSRoom)
	}
	return h
}
