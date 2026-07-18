package handler

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/nexusos/backend/internal/middleware"
	"github.com/nexusos/backend/internal/model"
)

func (h *Handler) logActivity(ctx context.Context, wsID, userID, entityID uuid.UUID, eventType, entityType string, entityTitle *string, prevState interface{}) uuid.UUID {
	var prevJSON []byte
	if prevState != nil {
		prevJSON, _ = json.Marshal(prevState)
	}

	var eventID uuid.UUID
	h.db.GetContext(ctx,
		&eventID,
		`INSERT INTO activity_events (workspace_id, actor_user_id, event_type, entity_type, entity_id, entity_title, previous_state)
		 VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
		wsID, userID, eventType, entityType, entityID, entityTitle, prevJSON,
	)
	return eventID
}

func strPtr(s string) *string { return &s }

func (h *Handler) UndoAction() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())
		eventID, err := uuid.Parse(chi.URLParam(r, "eventID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid event ID")
			return
		}

		tx, err := h.db.BeginTxx(r.Context(), nil)
		if err != nil {
			Error(w, http.StatusInternalServerError, "failed to start transaction")
			return
		}
		defer tx.Rollback()

		var event model.ActivityEvent
		err = tx.GetContext(r.Context(), &event,
			`UPDATE activity_events SET is_undone = true
			 WHERE id = $1 AND workspace_id = $2 AND actor_user_id = $3 AND is_undone = false
			 RETURNING *`,
			eventID, wsID, userID,
		)
		if err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				Error(w, http.StatusNotFound, "action not found or already undone")
				return
			}
			Error(w, http.StatusInternalServerError, "failed to load action")
			return
		}

		undone := false
		var opErr error

		switch event.EventType {
		case "create":
			switch event.EntityType {
			case "task":
				_, opErr = tx.ExecContext(r.Context(), "DELETE FROM tasks WHERE id = $1 AND workspace_id = $2", event.EntityID, wsID)
				undone = true
			case "page":
				_, opErr = tx.ExecContext(r.Context(), "UPDATE pages SET is_deleted = true WHERE id = $1 AND workspace_id = $2", event.EntityID, wsID)
				undone = true
			case "decision":
				_, opErr = tx.ExecContext(r.Context(), "DELETE FROM decisions WHERE id = $1 AND workspace_id = $2", event.EntityID, wsID)
				undone = true
			case "workflow":
				_, opErr = tx.ExecContext(r.Context(), "DELETE FROM workflows WHERE id = $1 AND workspace_id = $2", event.EntityID, wsID)
				undone = true
			}

		case "update":
			if event.PreviousState != nil {
				switch event.EntityType {
				case "task":
					var prev model.Task
					if json.Unmarshal([]byte(*event.PreviousState), &prev) == nil {
						_, opErr = tx.ExecContext(r.Context(),
							`UPDATE tasks SET
								title = $3, description = $4, status = $5, priority = $6,
								assignee_user_id = $7, page_id = $8, due_date = $9,
								completed_at = $10, sort_order = $11, labels = $12, is_deleted = $13
							 WHERE id = $1 AND workspace_id = $2`,
							event.EntityID, wsID, prev.Title, prev.Description, prev.Status, prev.Priority,
							prev.AssigneeUserID, prev.PageID, prev.DueDate,
							prev.CompletedAt, prev.SortOrder, prev.Labels, prev.IsDeleted,
						)
						undone = true
					}
				case "page":
					var prev model.Page
					if json.Unmarshal([]byte(*event.PreviousState), &prev) == nil {
						_, opErr = tx.ExecContext(r.Context(),
							`UPDATE pages SET
								parent_page_id = $3, title = $4, icon_emoji = $5, cover_image_url = $6,
								content_type = $7, content_json = $8, content_text = $9,
								sort_order = $10, is_locked = $11, is_deleted = $12
							 WHERE id = $1 AND workspace_id = $2`,
							event.EntityID, wsID, prev.ParentPageID, prev.Title, prev.IconEmoji, prev.CoverImageURL,
							prev.ContentType, prev.ContentJSON, prev.ContentText,
							prev.SortOrder, prev.IsLocked, prev.IsDeleted,
						)
						undone = true
					}
				case "decision":
					var prev model.Decision
					if json.Unmarshal([]byte(*event.PreviousState), &prev) == nil {
						_, opErr = tx.ExecContext(r.Context(),
							`UPDATE decisions SET
								title = $3, summary = $4, rationale = $5,
								alternatives_considered = $6, status = $7,
								participants = $8, is_deleted = $9
							 WHERE id = $1 AND workspace_id = $2`,
							event.EntityID, wsID, prev.Title, prev.Summary, prev.Rationale,
							prev.AlternativesConsidered, prev.Status, prev.Participants, prev.IsDeleted,
						)
						undone = true
					}
				}
			}

		case "delete":
			if event.PreviousState != nil {
				switch event.EntityType {
				case "task":
					_, opErr = tx.ExecContext(r.Context(), "UPDATE tasks SET is_deleted = false WHERE id = $1 AND workspace_id = $2", event.EntityID, wsID)
					undone = true
				case "page":
					_, opErr = tx.ExecContext(r.Context(), "UPDATE pages SET is_deleted = false, deleted_at = NULL WHERE id = $1 AND workspace_id = $2", event.EntityID, wsID)
					undone = true
				}
			}
		}

		if opErr != nil {
			h.logger.Error("undo action failed", "error", opErr, "event_id", eventID)
			Error(w, http.StatusInternalServerError, "failed to undo action")
			return
		}
		if !undone {
			Error(w, http.StatusBadRequest, "this action cannot be undone")
			return
		}

		if err := tx.Commit(); err != nil {
			Error(w, http.StatusInternalServerError, "failed to commit undo")
			return
		}
		JSON(w, http.StatusOK, map[string]string{"message": "action undone"})
	}
}
