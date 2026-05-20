package handler

import (
	"context"
	"encoding/json"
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

		var event model.ActivityEvent
		err = h.db.GetContext(r.Context(), &event,
			`SELECT * FROM activity_events
			 WHERE id = $1 AND workspace_id = $2 AND actor_user_id = $3 AND is_undone = false`,
			eventID, wsID, userID,
		)
		if err != nil {
			Error(w, http.StatusNotFound, "action not found or already undone")
			return
		}

		undone := false

		switch event.EventType {
		case "create":
			switch event.EntityType {
			case "task":
				h.db.ExecContext(r.Context(), "DELETE FROM tasks WHERE id = $1 AND workspace_id = $2", event.EntityID, wsID)
				undone = true
			case "page":
				h.db.ExecContext(r.Context(), "UPDATE pages SET is_deleted = true WHERE id = $1 AND workspace_id = $2", event.EntityID, wsID)
				undone = true
			case "decision":
				h.db.ExecContext(r.Context(), "DELETE FROM decisions WHERE id = $1 AND workspace_id = $2", event.EntityID, wsID)
				undone = true
			case "workflow":
				h.db.ExecContext(r.Context(), "DELETE FROM workflows WHERE id = $1 AND workspace_id = $2", event.EntityID, wsID)
				undone = true
			}

		case "update":
			if event.PreviousState != nil {
				var prev map[string]interface{}
				if json.Unmarshal([]byte(*event.PreviousState), &prev) == nil {
					switch event.EntityType {
					case "task":
						h.restoreFromState(r.Context(), "tasks", event.EntityID, wsID, prev)
						undone = true
					case "page":
						h.restoreFromState(r.Context(), "pages", event.EntityID, wsID, prev)
						undone = true
					case "decision":
						h.restoreFromState(r.Context(), "decisions", event.EntityID, wsID, prev)
						undone = true
					}
				}
			}

		case "delete":
			if event.PreviousState != nil {
				switch event.EntityType {
				case "task":
					h.db.ExecContext(r.Context(), "UPDATE tasks SET is_deleted = false WHERE id = $1 AND workspace_id = $2", event.EntityID, wsID)
					undone = true
				case "page":
					h.db.ExecContext(r.Context(), "UPDATE pages SET is_deleted = false WHERE id = $1 AND workspace_id = $2", event.EntityID, wsID)
					undone = true
				}
			}
		}

		if undone {
			h.db.ExecContext(r.Context(), "UPDATE activity_events SET is_undone = true WHERE id = $1", eventID)
			JSON(w, http.StatusOK, map[string]string{"message": "action undone"})
		} else {
			Error(w, http.StatusBadRequest, "this action cannot be undone")
		}
	}
}

func (h *Handler) restoreFromState(ctx context.Context, table string, entityID, wsID uuid.UUID, prev map[string]interface{}) {
	for key, val := range prev {
		switch key {
		case "id", "workspace_id", "created_at":
			continue
		}
		h.db.ExecContext(ctx,
			"UPDATE "+table+" SET "+key+" = $1 WHERE id = $2 AND workspace_id = $3",
			val, entityID, wsID,
		)
	}
}
