package model

import (
	"time"

	"github.com/google/uuid"
)

type Task struct {
	ID                  uuid.UUID    `db:"id" json:"id"`
	WorkspaceID         uuid.UUID    `db:"workspace_id" json:"workspace_id"`
	PageID              *uuid.UUID   `db:"page_id" json:"page_id"`
	Title               string       `db:"title" json:"title"`
	Description         *string      `db:"description" json:"description"`
	Status              string       `db:"status" json:"status"`
	Priority            string       `db:"priority" json:"priority"`
	AssigneeUserID      *uuid.UUID   `db:"assignee_user_id" json:"assignee_user_id"`
	CreatedByUserID     uuid.UUID    `db:"created_by_user_id" json:"created_by_user_id"`
	DueDate             *time.Time   `db:"due_date" json:"due_date"`
	CompletedAt         *time.Time   `db:"completed_at" json:"completed_at"`
	SortOrder           float64      `db:"sort_order" json:"sort_order"`
	Labels              StringArray  `db:"labels" json:"labels"`
	CreatedAt           time.Time    `db:"created_at" json:"created_at"`
	UpdatedAt           time.Time    `db:"updated_at" json:"updated_at"`
	IsDeleted           bool         `db:"is_deleted" json:"is_deleted"`
	ExtractedFromPageID *uuid.UUID   `db:"extracted_from_page_id" json:"extracted_from_page_id"`
	ExtractedAt         *time.Time   `db:"extracted_at" json:"extracted_at"`
	GoogleEventID       *string      `db:"google_event_id" json:"google_event_id"`
}

type TaskComment struct {
	ID        uuid.UUID `db:"id" json:"id"`
	TaskID    uuid.UUID `db:"task_id" json:"task_id"`
	UserID    uuid.UUID `db:"user_id" json:"user_id"`
	Content   string    `db:"content" json:"content"`
	CreatedAt time.Time `db:"created_at" json:"created_at"`
	UpdatedAt time.Time `db:"updated_at" json:"updated_at"`
	IsDeleted bool      `db:"is_deleted" json:"is_deleted"`
}

type TaskWithAssignee struct {
	Task
	AssigneeDisplayName *string `db:"assignee_display_name" json:"assignee_display_name"`
	AssigneeAvatarColor *string `db:"assignee_avatar_color" json:"assignee_avatar_color"`
}

const (
	TaskStatusTodo       = "todo"
	TaskStatusInProgress = "in_progress"
	TaskStatusInReview   = "in_review"
	TaskStatusDone       = "done"
	TaskStatusCancelled  = "cancelled"

	TaskPriorityCritical = "critical"
	TaskPriorityHigh     = "high"
	TaskPriorityMedium   = "medium"
	TaskPriorityLow      = "low"
	TaskPriorityNone     = "none"
)
