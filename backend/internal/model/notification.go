package model

import (
	"time"

	"github.com/google/uuid"
)

type Notification struct {
	ID          uuid.UUID       `db:"id" json:"id"`
	WorkspaceID uuid.UUID       `db:"workspace_id" json:"workspace_id"`
	UserID      uuid.UUID       `db:"user_id" json:"user_id"`
	Type        string          `db:"type" json:"type"`
	Title       string          `db:"title" json:"title"`
	Body        *string         `db:"body" json:"body"`
	EntityType  *string         `db:"entity_type" json:"entity_type"`
	EntityID    *uuid.UUID      `db:"entity_id" json:"entity_id"`
	ActorUserID *uuid.UUID      `db:"actor_user_id" json:"actor_user_id"`
	IsRead      bool            `db:"is_read" json:"is_read"`
	ReadAt      *time.Time      `db:"read_at" json:"read_at"`
	CreatedAt   time.Time       `db:"created_at" json:"created_at"`
	Metadata    NullableJSON `db:"metadata" json:"metadata"`
}

type NotificationWithActor struct {
	Notification
	ActorDisplayName *string `db:"actor_display_name" json:"actor_display_name"`
	ActorAvatarColor *string `db:"actor_avatar_color" json:"actor_avatar_color"`
}
