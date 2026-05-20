package model

import (
	"time"

	"github.com/google/uuid"
)

type Page struct {
	ID                 uuid.UUID       `db:"id" json:"id"`
	WorkspaceID        uuid.UUID       `db:"workspace_id" json:"workspace_id"`
	ParentPageID       *uuid.UUID      `db:"parent_page_id" json:"parent_page_id"`
	Title              string          `db:"title" json:"title"`
	IconEmoji          *string         `db:"icon_emoji" json:"icon_emoji"`
	CoverImageURL      *string         `db:"cover_image_url" json:"cover_image_url"`
	ContentType        string          `db:"content_type" json:"content_type"`
	ContentJSON        NullableJSON    `db:"content_json" json:"content_json,omitempty"`
	ContentText        *string         `db:"content_text" json:"content_text"`
	YjsState           []byte          `db:"yjs_state" json:"-"`
	CreatedByUserID    uuid.UUID       `db:"created_by_user_id" json:"created_by_user_id"`
	LastEditedByUserID *uuid.UUID      `db:"last_edited_by_user_id" json:"last_edited_by_user_id"`
	CreatedAt          time.Time       `db:"created_at" json:"created_at"`
	UpdatedAt          time.Time       `db:"updated_at" json:"updated_at"`
	SortOrder          float64         `db:"sort_order" json:"sort_order"`
	IsDeleted          bool            `db:"is_deleted" json:"is_deleted"`
	DeletedAt          *time.Time      `db:"deleted_at" json:"deleted_at"`
	WordCount          int             `db:"word_count" json:"word_count"`
	IsLocked           bool            `db:"is_locked" json:"is_locked"`
	EmbeddingUpdatedAt *time.Time      `db:"embedding_updated_at" json:"embedding_updated_at"`
}

type PageFavorite struct {
	UserID      uuid.UUID `db:"user_id" json:"user_id"`
	PageID      uuid.UUID `db:"page_id" json:"page_id"`
	WorkspaceID uuid.UUID `db:"workspace_id" json:"workspace_id"`
	FavoritedAt time.Time `db:"favorited_at" json:"favorited_at"`
}

type PageVersion struct {
	ID              uuid.UUID  `db:"id" json:"id"`
	PageID          uuid.UUID  `db:"page_id" json:"page_id"`
	VersionNumber   int        `db:"version_number" json:"version_number"`
	SnapshotJSON    NullableJSON    `db:"snapshot_json" json:"snapshot_json,omitempty"`
	YjsState        []byte     `db:"yjs_state" json:"-"`
	CreatedByUserID uuid.UUID  `db:"created_by_user_id" json:"created_by_user_id"`
	CreatedAt       time.Time  `db:"created_at" json:"created_at"`
	Description     *string    `db:"description" json:"description"`
	IsNamed         bool       `db:"is_named" json:"is_named"`
	Name            *string    `db:"name" json:"name"`
}

type PageTreeItem struct {
	Page
	Children    []PageTreeItem `json:"children"`
	IsFavorited bool           `json:"is_favorited"`
}

const (
	ContentTypeDocument = "document"
	ContentTypeCode     = "code"
	ContentTypeKanban   = "kanban"
	ContentTypeDatabase = "database"
)
