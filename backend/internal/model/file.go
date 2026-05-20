package model

import (
	"time"

	"github.com/google/uuid"
)

type FileAttachment struct {
	ID               uuid.UUID  `db:"id" json:"id"`
	WorkspaceID      uuid.UUID  `db:"workspace_id" json:"workspace_id"`
	PageID           *uuid.UUID `db:"page_id" json:"page_id"`
	UploadedByUserID uuid.UUID  `db:"uploaded_by_user_id" json:"uploaded_by_user_id"`
	OriginalFilename string     `db:"original_filename" json:"original_filename"`
	StoredFilename   string     `db:"stored_filename" json:"stored_filename"`
	MimeType         string     `db:"mime_type" json:"mime_type"`
	SizeBytes        int64      `db:"size_bytes" json:"size_bytes"`
	StorageBucket    string     `db:"storage_bucket" json:"storage_bucket"`
	StorageKey       string     `db:"storage_key" json:"storage_key"`
	ThumbnailKey     *string    `db:"thumbnail_key" json:"thumbnail_key"`
	CreatedAt        time.Time  `db:"created_at" json:"created_at"`
	IsDeleted        bool       `db:"is_deleted" json:"is_deleted"`
}
