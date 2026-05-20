package model

import (
	"time"

	"github.com/google/uuid"
)

type Workspace struct {
	ID          uuid.UUID       `db:"id" json:"id"`
	Name        string          `db:"name" json:"name"`
	Slug        string          `db:"slug" json:"slug"`
	Description *string         `db:"description" json:"description"`
	IconEmoji   *string         `db:"icon_emoji" json:"icon_emoji"`
	IconURL     *string         `db:"icon_url" json:"icon_url"`
	OwnerID     uuid.UUID       `db:"owner_id" json:"owner_id"`
	CreatedAt   time.Time       `db:"created_at" json:"created_at"`
	UpdatedAt   time.Time       `db:"updated_at" json:"updated_at"`
	IsArchived  bool            `db:"is_archived" json:"is_archived"`
	Settings    NullableJSON `db:"settings" json:"settings"`
}

type WorkspaceMember struct {
	ID              uuid.UUID  `db:"id" json:"id"`
	WorkspaceID     uuid.UUID  `db:"workspace_id" json:"workspace_id"`
	UserID          uuid.UUID  `db:"user_id" json:"user_id"`
	Role            string     `db:"role" json:"role"`
	JoinedAt        time.Time  `db:"joined_at" json:"joined_at"`
	InvitedByUserID *uuid.UUID `db:"invited_by_user_id" json:"invited_by_user_id"`
}

type WorkspaceInvitation struct {
	ID              uuid.UUID  `db:"id" json:"id"`
	WorkspaceID     uuid.UUID  `db:"workspace_id" json:"workspace_id"`
	InvitedEmail    string     `db:"invited_email" json:"invited_email"`
	InvitedByUserID uuid.UUID  `db:"invited_by_user_id" json:"invited_by_user_id"`
	Role            string     `db:"role" json:"role"`
	Token           string     `db:"token" json:"token"`
	CreatedAt       time.Time  `db:"created_at" json:"created_at"`
	ExpiresAt       time.Time  `db:"expires_at" json:"expires_at"`
	AcceptedAt      *time.Time `db:"accepted_at" json:"accepted_at"`
	IsExpired       bool       `db:"is_expired" json:"is_expired"`
}

type MemberWithUser struct {
	WorkspaceMember
	Email       string  `db:"email" json:"email"`
	Username    string  `db:"username" json:"username"`
	DisplayName string  `db:"display_name" json:"display_name"`
	AvatarURL   *string `db:"avatar_url" json:"avatar_url"`
	AvatarColor string  `db:"avatar_color" json:"avatar_color"`
}

const (
	RoleOwner  = "owner"
	RoleEditor = "editor"
	RoleViewer = "viewer"
)
