package model

import (
	"time"

	"github.com/google/uuid"
)

type WorkspaceHealthSnapshot struct {
	ID                      uuid.UUID `db:"id" json:"id"`
	WorkspaceID             uuid.UUID `db:"workspace_id" json:"workspace_id"`
	KnowledgeFreshnessScore float32   `db:"knowledge_freshness_score" json:"knowledge_freshness_score"`
	FragmentationScore      float32   `db:"fragmentation_score" json:"fragmentation_score"`
	WorkflowBottleneckCount int       `db:"workflow_bottleneck_count" json:"workflow_bottleneck_count"`
	TaskOverloadCount       int       `db:"task_overload_count" json:"task_overload_count"`
	StalePageCount          int       `db:"stale_page_count" json:"stale_page_count"`
	DuplicateClusterCount   int       `db:"duplicate_cluster_count" json:"duplicate_cluster_count"`
	UnresolvedDecisionCount int       `db:"unresolved_decision_count" json:"unresolved_decision_count"`
	ComputedAt              time.Time `db:"computed_at" json:"computed_at"`
}

type ActivityEvent struct {
	ID            uuid.UUID    `db:"id" json:"id"`
	WorkspaceID   uuid.UUID    `db:"workspace_id" json:"workspace_id"`
	ActorUserID   uuid.UUID    `db:"actor_user_id" json:"actor_user_id"`
	EventType     string       `db:"event_type" json:"event_type"`
	EntityType    string       `db:"entity_type" json:"entity_type"`
	EntityID      uuid.UUID    `db:"entity_id" json:"entity_id"`
	EntityTitle   *string      `db:"entity_title" json:"entity_title"`
	Metadata      NullableJSON `db:"metadata" json:"metadata"`
	PreviousState *string      `db:"previous_state" json:"previous_state,omitempty"`
	IsUndone      bool         `db:"is_undone" json:"is_undone"`
	CreatedAt     time.Time    `db:"created_at" json:"created_at"`
}
