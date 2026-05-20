package handler

import (
	"net/http"

	"github.com/nexusos/backend/internal/middleware"
	"github.com/nexusos/backend/internal/model"
)

func (h *Handler) GetHealthDashboard() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())

		var snapshot model.WorkspaceHealthSnapshot
		err := h.db.GetContext(r.Context(), &snapshot,
			`SELECT * FROM workspace_health_snapshots
			 WHERE workspace_id = $1 ORDER BY computed_at DESC LIMIT 1`, wsID,
		)
		if err != nil {
			var pageCount, taskCount, stalePages, overdueTasks int

			h.db.GetContext(r.Context(), &pageCount,
				"SELECT COUNT(*) FROM pages WHERE workspace_id = $1 AND is_deleted = false", wsID)
			h.db.GetContext(r.Context(), &taskCount,
				"SELECT COUNT(*) FROM tasks WHERE workspace_id = $1 AND is_deleted = false", wsID)
			h.db.GetContext(r.Context(), &stalePages,
				"SELECT COUNT(*) FROM pages WHERE workspace_id = $1 AND is_deleted = false AND updated_at < now() - interval '30 days'", wsID)
			h.db.GetContext(r.Context(), &overdueTasks,
				"SELECT COUNT(*) FROM tasks WHERE workspace_id = $1 AND is_deleted = false AND due_date < CURRENT_DATE AND status != 'done'", wsID)

			JSON(w, http.StatusOK, map[string]interface{}{
				"total_pages":   pageCount,
				"total_tasks":   taskCount,
				"stale_pages":   stalePages,
				"overdue_tasks": overdueTasks,
				"computed_live": true,
			})
			return
		}

		JSON(w, http.StatusOK, snapshot)
	}
}

func (h *Handler) ListActivity() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		page, perPage := paginationParams(r)
		offset := (page - 1) * perPage

		var events []model.ActivityEvent
		err := h.db.SelectContext(r.Context(), &events,
			`SELECT * FROM activity_events
			 WHERE workspace_id = $1
			 ORDER BY created_at DESC
			 LIMIT $2 OFFSET $3`,
			wsID, perPage, offset,
		)
		if err != nil {
			Error(w, http.StatusInternalServerError, "failed to list activity")
			return
		}
		if events == nil {
			events = []model.ActivityEvent{}
		}

		var total int
		h.db.GetContext(r.Context(), &total,
			"SELECT COUNT(*) FROM activity_events WHERE workspace_id = $1", wsID,
		)

		JSON(w, http.StatusOK, PaginatedResponse{
			Data:       events,
			TotalCount: total,
			Page:       page,
			PerPage:    perPage,
		})
	}
}
