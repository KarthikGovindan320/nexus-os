package model

import (
	"time"

	"github.com/google/uuid"
)

type Workflow struct {
	ID              uuid.UUID       `db:"id" json:"id"`
	WorkspaceID     uuid.UUID       `db:"workspace_id" json:"workspace_id"`
	Title           string          `db:"title" json:"title"`
	Description     *string         `db:"description" json:"description"`
	WorkflowType    string          `db:"workflow_type" json:"workflow_type"`
	TriggerType     string          `db:"trigger_type" json:"trigger_type"`
	TriggerConfig   NullableJSON `db:"trigger_config" json:"trigger_config"`
	Definition      NullableJSON `db:"definition" json:"definition"`
	Version         int             `db:"version" json:"version"`
	IsActive        bool            `db:"is_active" json:"is_active"`
	CreatedByUserID uuid.UUID       `db:"created_by_user_id" json:"created_by_user_id"`
	CreatedAt       time.Time       `db:"created_at" json:"created_at"`
	UpdatedAt       time.Time       `db:"updated_at" json:"updated_at"`
	IsDeleted       bool            `db:"is_deleted" json:"is_deleted"`
}

type WorkflowExecution struct {
	ID                uuid.UUID       `db:"id" json:"id"`
	WorkflowID        uuid.UUID       `db:"workflow_id" json:"workflow_id"`
	WorkspaceID       uuid.UUID       `db:"workspace_id" json:"workspace_id"`
	WorkflowVersion   int             `db:"workflow_version" json:"workflow_version"`
	Status            string          `db:"status" json:"status"`
	CurrentNodeID     *string         `db:"current_node_id" json:"current_node_id"`
	RuntimeContext    NullableJSON `db:"runtime_context" json:"runtime_context"`
	TriggerData       NullableJSON `db:"trigger_data" json:"trigger_data"`
	StartedAt         *time.Time      `db:"started_at" json:"started_at"`
	CompletedAt       *time.Time      `db:"completed_at" json:"completed_at"`
	FailedAt          *time.Time      `db:"failed_at" json:"failed_at"`
	FailureReason     *string         `db:"failure_reason" json:"failure_reason"`
	InitiatedByUserID *uuid.UUID      `db:"initiated_by_user_id" json:"initiated_by_user_id"`
	CreatedAt         time.Time       `db:"created_at" json:"created_at"`
	UpdatedAt         time.Time       `db:"updated_at" json:"updated_at"`
}

type WorkflowExecutionLog struct {
	ID          uuid.UUID       `db:"id" json:"id"`
	ExecutionID uuid.UUID       `db:"execution_id" json:"execution_id"`
	WorkspaceID uuid.UUID       `db:"workspace_id" json:"workspace_id"`
	NodeID      string          `db:"node_id" json:"node_id"`
	EventType   string          `db:"event_type" json:"event_type"`
	EventData   NullableJSON `db:"event_data" json:"event_data"`
	ActorUserID *uuid.UUID      `db:"actor_user_id" json:"actor_user_id"`
	OccurredAt  time.Time       `db:"occurred_at" json:"occurred_at"`
}

const (
	WorkflowTypeSequential  = "sequential"
	WorkflowTypeParallel    = "parallel"
	WorkflowTypeConditional = "conditional"

	TriggerTypeManual   = "manual"
	TriggerTypeEvent    = "event"
	TriggerTypeSchedule = "schedule"
	TriggerTypeWebhook  = "webhook"

	ExecStatusPending         = "pending"
	ExecStatusRunning         = "running"
	ExecStatusPaused          = "paused"
	ExecStatusWaitingForInput = "waiting_for_input"
	ExecStatusCompleted       = "completed"
	ExecStatusFailed          = "failed"
	ExecStatusCancelled       = "cancelled"
)
