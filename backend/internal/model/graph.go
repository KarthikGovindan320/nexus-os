package model

import (
	"time"

	"github.com/google/uuid"
)

type GraphNode struct {
	ID             uuid.UUID  `db:"id" json:"id"`
	WorkspaceID    uuid.UUID  `db:"workspace_id" json:"workspace_id"`
	EntityType     string     `db:"entity_type" json:"entity_type"`
	EntityID       uuid.UUID  `db:"entity_id" json:"entity_id"`
	Label          string     `db:"label" json:"label"`
	EmbeddingID    *string    `db:"embedding_id" json:"embedding_id"`
	LastEmbeddedAt *time.Time `db:"last_embedded_at" json:"last_embedded_at"`
	CreatedAt      time.Time  `db:"created_at" json:"created_at"`
	UpdatedAt      time.Time  `db:"updated_at" json:"updated_at"`
	IsDeleted      bool       `db:"is_deleted" json:"is_deleted"`
}

type GraphEdge struct {
	ID              uuid.UUID       `db:"id" json:"id"`
	WorkspaceID     uuid.UUID       `db:"workspace_id" json:"workspace_id"`
	SourceNodeID    uuid.UUID       `db:"source_node_id" json:"source_node_id"`
	TargetNodeID    uuid.UUID       `db:"target_node_id" json:"target_node_id"`
	EdgeType        string          `db:"edge_type" json:"edge_type"`
	Origin          string          `db:"origin" json:"origin"`
	Confidence      *float32        `db:"confidence" json:"confidence"`
	CreatedByUserID *uuid.UUID      `db:"created_by_user_id" json:"created_by_user_id"`
	Metadata        NullableJSON `db:"metadata" json:"metadata"`
	CreatedAt       time.Time       `db:"created_at" json:"created_at"`
	IsDeleted       bool            `db:"is_deleted" json:"is_deleted"`
}

type GraphSnapshot struct {
	ID           uuid.UUID       `db:"id" json:"id"`
	WorkspaceID  uuid.UUID       `db:"workspace_id" json:"workspace_id"`
	SnapshotData NullableJSON `db:"snapshot_data" json:"snapshot_data"`
	NodeCount    int             `db:"node_count" json:"node_count"`
	EdgeCount    int             `db:"edge_count" json:"edge_count"`
	ComputedAt   time.Time       `db:"computed_at" json:"computed_at"`
	ExpiresAt    time.Time       `db:"expires_at" json:"expires_at"`
}

const (
	EdgeOriginExplicit   = "explicit"
	EdgeOriginStructural = "structural"
	EdgeOriginSemantic   = "semantic"
	EdgeOriginTemporal   = "temporal"
)
