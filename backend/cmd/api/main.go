package main

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/minio/minio-go/v7"
	"github.com/minio/minio-go/v7/pkg/credentials"
	"github.com/redis/go-redis/v9"

	"github.com/nexusos/backend/internal/config"
	"github.com/nexusos/backend/internal/database"
	"github.com/nexusos/backend/internal/email"
	"github.com/nexusos/backend/internal/scheduler"
	"github.com/nexusos/backend/internal/server"
	"github.com/nexusos/backend/internal/ws"
)

func main() {
	cfg := config.Load()
	logger := setupLogger(cfg)

	if err := cfg.Validate(); err != nil {
		logger.Error("invalid configuration", "error", err)
		os.Exit(1)
	}
	if cfg.SecretKey == config.DefaultSecretKey {
		logger.Warn("using default development SECRET_KEY; set a strong SECRET_KEY before deploying to production")
	}

	db, err := database.Connect(cfg.DatabaseURL)
	if err != nil {
		logger.Error("database connection failed", "error", err)
		os.Exit(1)
	}
	defer db.Close()
	logger.Info("database connected")

	// Auto-migrate
	db.MustExec(`ALTER TABLE activity_events ADD COLUMN IF NOT EXISTS previous_state JSONB`)
	db.MustExec(`ALTER TABLE activity_events ADD COLUMN IF NOT EXISTS is_undone BOOLEAN NOT NULL DEFAULT false`)
	db.MustExec(`ALTER TABLE ai_agents DROP CONSTRAINT IF EXISTS ai_agents_agent_type_check`)
	db.MustExec(`ALTER TABLE ai_agents ADD CONSTRAINT ai_agents_agent_type_check CHECK (agent_type IN ('assistant','monitor','reviewer','organizer','documentation','planning','research','qa'))`)
	db.MustExec(`ALTER TABLE ai_agent_suggestions ALTER COLUMN payload SET DEFAULT '{}'::jsonb`)

	// Meetings tables
	db.MustExec(`CREATE TABLE IF NOT EXISTS meetings (
		id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
		workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
		title TEXT NOT NULL,
		description TEXT,
		mode TEXT NOT NULL DEFAULT 'general' CHECK (mode IN ('standup','planning','incident','brainstorm','general')),
		status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','live','ended','cancelled')),
		scheduled_at TIMESTAMPTZ NOT NULL DEFAULT now(),
		ended_at TIMESTAMPTZ,
		agenda_items JSONB NOT NULL DEFAULT '[]'::jsonb,
		notes TEXT NOT NULL DEFAULT '',
		action_items JSONB NOT NULL DEFAULT '[]'::jsonb,
		created_by_user_id UUID NOT NULL REFERENCES users(id),
		created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
		updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
		is_deleted BOOLEAN NOT NULL DEFAULT false
	)`)
	db.MustExec(`CREATE TABLE IF NOT EXISTS meeting_participants (
		id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
		meeting_id UUID NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
		user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		role TEXT NOT NULL DEFAULT 'participant' CHECK (role IN ('organizer','participant','observer')),
		joined_at TIMESTAMPTZ,
		UNIQUE (meeting_id, user_id)
	)`)
	db.MustExec(`ALTER TABLE meetings ADD COLUMN IF NOT EXISTS recording_storage_key TEXT`)
	db.MustExec(`ALTER TABLE meetings ADD COLUMN IF NOT EXISTS recording_file_name TEXT`)
	db.MustExec(`ALTER TABLE meetings ADD COLUMN IF NOT EXISTS recording_size_bytes BIGINT`)
	db.MustExec(`ALTER TABLE meetings ADD COLUMN IF NOT EXISTS recording_metadata JSONB DEFAULT '[]'::jsonb`)
	db.MustExec(`ALTER TABLE meetings ADD COLUMN IF NOT EXISTS transcript_status TEXT NOT NULL DEFAULT 'none'`)
	db.MustExec(`ALTER TABLE meetings ADD COLUMN IF NOT EXISTS transcript_text TEXT NOT NULL DEFAULT ''`)
	db.MustExec(`ALTER TABLE meetings ADD COLUMN IF NOT EXISTS transcript_segments JSONB DEFAULT '[]'::jsonb`)

	db.MustExec(`CREATE TABLE IF NOT EXISTS google_calendar_tokens (
		id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
		user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		access_token TEXT NOT NULL,
		refresh_token TEXT NOT NULL,
		token_type TEXT NOT NULL DEFAULT 'Bearer',
		expiry TIMESTAMPTZ NOT NULL,
		created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
		updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
		UNIQUE (user_id)
	)`)
	db.MustExec(`ALTER TABLE meetings ADD COLUMN IF NOT EXISTS google_event_id TEXT`)
	db.MustExec(`ALTER TABLE tasks ADD COLUMN IF NOT EXISTS google_event_id TEXT`)

	db.MustExec(`CREATE TABLE IF NOT EXISTS ai_conversation_files (
		id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
		conversation_id UUID NOT NULL REFERENCES ai_conversations(id) ON DELETE CASCADE,
		file_name TEXT NOT NULL,
		file_size BIGINT NOT NULL DEFAULT 0,
		content_text TEXT NOT NULL DEFAULT '',
		storage_key TEXT NOT NULL DEFAULT '',
		created_at TIMESTAMPTZ NOT NULL DEFAULT now()
	)`)

	redisOpts, err := redis.ParseURL(cfg.RedisURL)
	if err != nil {
		logger.Error("invalid redis URL", "error", err)
		os.Exit(1)
	}
	rdb := redis.NewClient(redisOpts)
	defer rdb.Close()
	if err := rdb.Ping(context.Background()).Err(); err != nil {
		logger.Warn("redis not available, continuing without cache", "error", err)
	} else {
		logger.Info("redis connected")
	}

	minioClient, err := minio.New(cfg.MinioEndpoint, &minio.Options{
		Creds:  credentials.NewStaticV4(cfg.MinioAccessKey, cfg.MinioSecretKey, ""),
		Secure: cfg.MinioUseSSL,
	})
	if err != nil {
		logger.Warn("minio client creation failed, file uploads disabled", "error", err)
	}

	hub := ws.NewHub(logger)
	go hub.Run()

	emailSvc := email.NewService(cfg, logger)
	sched := scheduler.New(db, emailSvc, logger)
	sched.Start()
	defer sched.Stop()

	srv := server.New(server.Deps{
		Config: cfg,
		DB:     db,
		Redis:  rdb,
		MinIO:  minioClient,
		Hub:    hub,
		Logger: logger,
	})

	httpServer := &http.Server{
		Addr:         fmt.Sprintf(":%d", cfg.Port),
		Handler:      srv.Router(),
		ReadTimeout:  15 * time.Second,
		WriteTimeout: 150 * time.Second,
		IdleTimeout:  120 * time.Second,
	}

	quit := make(chan os.Signal, 1)
	signal.Notify(quit, os.Interrupt, syscall.SIGTERM)

	go func() {
		logger.Info("server starting", "port", cfg.Port, "env", cfg.Environment)
		if err := httpServer.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			logger.Error("server failed", "error", err)
			os.Exit(1)
		}
	}()

	<-quit
	logger.Info("shutting down gracefully...")

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	if err := httpServer.Shutdown(ctx); err != nil {
		logger.Error("forced shutdown", "error", err)
	}
	logger.Info("server stopped")
}

func setupLogger(cfg *config.Config) *slog.Logger {
	var level slog.Level
	switch cfg.LogLevel {
	case "debug":
		level = slog.LevelDebug
	case "warn":
		level = slog.LevelWarn
	case "error":
		level = slog.LevelError
	default:
		level = slog.LevelInfo
	}
	opts := &slog.HandlerOptions{Level: level}
	var h slog.Handler
	if cfg.IsDevelopment() {
		h = slog.NewTextHandler(os.Stdout, opts)
	} else {
		h = slog.NewJSONHandler(os.Stdout, opts)
	}
	return slog.New(h)
}
