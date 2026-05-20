package model

import (
	"time"

	"github.com/google/uuid"
)

type Whiteboard struct {
	ID               uuid.UUID  `db:"id" json:"id"`
	WorkspaceID      uuid.UUID  `db:"workspace_id" json:"workspace_id"`
	Title            string     `db:"title" json:"title"`
	CRDTState        *string    `db:"crdt_state" json:"crdt_state,omitempty"`
	ThumbnailURL     *string    `db:"thumbnail_url" json:"thumbnail_url"`
	AssociatedPageID *uuid.UUID `db:"associated_page_id" json:"associated_page_id"`
	CreatedByUserID  uuid.UUID  `db:"created_by_user_id" json:"created_by_user_id"`
	CreatedAt        time.Time  `db:"created_at" json:"created_at"`
	UpdatedAt        time.Time  `db:"updated_at" json:"updated_at"`
	IsDeleted        bool       `db:"is_deleted" json:"is_deleted"`
}
