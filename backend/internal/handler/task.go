package handler

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/nexusos/backend/internal/middleware"
	"github.com/nexusos/backend/internal/model"
)

func (h *Handler) ListTasks() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())
		status := r.URL.Query().Get("status")
		assignee := r.URL.Query().Get("assignee")

		query := `SELECT t.*, u.display_name AS assignee_display_name, u.avatar_color AS assignee_avatar_color
				  FROM tasks t
				  LEFT JOIN users u ON t.assignee_user_id = u.id
				  WHERE t.workspace_id = $1 AND t.is_deleted = false`
		args := []interface{}{wsID}
		argIdx := 2

		if status != "" {
			statuses := strings.Split(status, ",")
			if len(statuses) == 1 {
				query += " AND t.status = $" + itoa(argIdx)
				args = append(args, statuses[0])
				argIdx++
			} else {
				placeholders := make([]string, len(statuses))
				for i, s := range statuses {
					placeholders[i] = "$" + itoa(argIdx)
					args = append(args, s)
					argIdx++
				}
				query += " AND t.status IN (" + strings.Join(placeholders, ",") + ")"
			}
		}
		if assignee == "me" {
			query += " AND t.assignee_user_id = $" + itoa(argIdx)
			args = append(args, userID)
			argIdx++
		} else if assignee != "" {
			uid, err := uuid.Parse(assignee)
			if err == nil {
				query += " AND t.assignee_user_id = $" + itoa(argIdx)
				args = append(args, uid)
				argIdx++
			}
		}
		query += " ORDER BY t.sort_order, t.created_at DESC"

		var tasks []model.TaskWithAssignee
		err := h.db.SelectContext(r.Context(), &tasks, query, args...)
		if err != nil {
			h.logger.Error("list tasks", "error", err)
			Error(w, http.StatusInternalServerError, "failed to list tasks")
			return
		}
		if tasks == nil {
			tasks = []model.TaskWithAssignee{}
		}
		JSON(w, http.StatusOK, tasks)
	}
}

func (h *Handler) CreateTask() http.HandlerFunc {
	type request struct {
		Title          string     `json:"title"`
		Description    *string    `json:"description"`
		Status         string     `json:"status"`
		Priority       string     `json:"priority"`
		AssigneeUserID *uuid.UUID `json:"assignee_user_id"`
		PageID         *uuid.UUID `json:"page_id"`
		DueDate        *string    `json:"due_date"`
		Labels         []string   `json:"labels"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())

		var req request
		if err := decode(r, &req); err != nil {
			Error(w, http.StatusBadRequest, "invalid request body")
			return
		}
		if req.Title == "" {
			Error(w, http.StatusBadRequest, "title is required")
			return
		}
		if req.Status == "" {
			req.Status = model.TaskStatusTodo
		}
		if req.Priority == "" {
			req.Priority = model.TaskPriorityMedium
		}
		if req.Labels == nil {
			req.Labels = []string{}
		}

		var maxSort float64
		h.db.GetContext(r.Context(), &maxSort,
			"SELECT COALESCE(MAX(sort_order), 0) FROM tasks WHERE workspace_id = $1 AND status = $2 AND is_deleted = false",
			wsID, req.Status,
		)

		labels := model.StringArray(req.Labels)

		var task model.Task
		err := h.db.GetContext(r.Context(), &task,
			`INSERT INTO tasks (workspace_id, page_id, title, description, status, priority, assignee_user_id, created_by_user_id, due_date, labels, sort_order)
			 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING *`,
			wsID, req.PageID, req.Title, req.Description, req.Status, req.Priority,
			req.AssigneeUserID, userID, req.DueDate, labels, maxSort+1,
		)
		if err != nil {
			h.logger.Error("create task", "error", err)
			Error(w, http.StatusInternalServerError, "failed to create task")
			return
		}
		go h.logActivity(context.Background(), wsID, userID, task.ID, "create", "task", &task.Title, nil)
		JSON(w, http.StatusCreated, task)
	}
}

func (h *Handler) GetTask() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		taskID, err := uuid.Parse(chi.URLParam(r, "taskID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid task ID")
			return
		}

		var task model.TaskWithAssignee
		err = h.db.GetContext(r.Context(), &task,
			`SELECT t.*, u.display_name AS assignee_display_name, u.avatar_color AS assignee_avatar_color
			 FROM tasks t
			 LEFT JOIN users u ON t.assignee_user_id = u.id
			 WHERE t.id = $1 AND t.workspace_id = $2`, taskID, wsID,
		)
		if err != nil {
			Error(w, http.StatusNotFound, "task not found")
			return
		}
		JSON(w, http.StatusOK, task)
	}
}

func (h *Handler) UpdateTask() http.HandlerFunc {
	type request struct {
		Title          *string    `json:"title"`
		Description    *string    `json:"description"`
		Status         *string    `json:"status"`
		Priority       *string    `json:"priority"`
		AssigneeUserID *uuid.UUID `json:"assignee_user_id"`
		PageID         *uuid.UUID `json:"page_id"`
		DueDate        *string    `json:"due_date"`
		Labels         []string   `json:"labels"`
		SortOrder      *float64   `json:"sort_order"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())
		taskID, err := uuid.Parse(chi.URLParam(r, "taskID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid task ID")
			return
		}

		var req request
		if err := decode(r, &req); err != nil {
			Error(w, http.StatusBadRequest, "invalid request body")
			return
		}

		// Capture previous state for undo
		var prev model.Task
		h.db.GetContext(r.Context(), &prev, "SELECT * FROM tasks WHERE id = $1 AND workspace_id = $2", taskID, wsID)

		var completedAt *time.Time
		if req.Status != nil && *req.Status == model.TaskStatusDone {
			now := time.Now()
			completedAt = &now
		}

		var labels *model.StringArray
		if req.Labels != nil {
			sa := model.StringArray(req.Labels)
			labels = &sa
		}

		var task model.Task
		err = h.db.GetContext(r.Context(), &task,
			`UPDATE tasks SET
				title = COALESCE($3, title),
				description = COALESCE($4, description),
				status = COALESCE($5, status),
				priority = COALESCE($6, priority),
				assignee_user_id = COALESCE($7, assignee_user_id),
				page_id = COALESCE($8, page_id),
				due_date = COALESCE($9, due_date),
				labels = COALESCE($10, labels),
				sort_order = COALESCE($11, sort_order),
				completed_at = COALESCE($12, completed_at)
			 WHERE id = $1 AND workspace_id = $2 RETURNING *`,
			taskID, wsID, req.Title, req.Description, req.Status, req.Priority,
			req.AssigneeUserID, req.PageID, req.DueDate, labels, req.SortOrder, completedAt,
		)
		if err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				Error(w, http.StatusNotFound, "task not found")
				return
			}
			h.logger.Error("update task", "error", err)
			Error(w, http.StatusInternalServerError, "failed to update task")
			return
		}
		go h.logActivity(context.Background(), wsID, userID, task.ID, "update", "task", &task.Title, prev)
		go h.syncTaskToGoogleCalendar(context.Background(), userID, task.ID, wsID, task.Title, task.Status, task.Priority, task.DueDate)
		JSON(w, http.StatusOK, task)
	}
}

func (h *Handler) DeleteTask() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())
		taskID, err := uuid.Parse(chi.URLParam(r, "taskID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid task ID")
			return
		}
		var prev model.Task
		h.db.GetContext(r.Context(), &prev, "SELECT * FROM tasks WHERE id = $1 AND workspace_id = $2", taskID, wsID)
		h.db.ExecContext(r.Context(),
			"UPDATE tasks SET is_deleted = true WHERE id = $1 AND workspace_id = $2",
			taskID, wsID,
		)
		go h.logActivity(context.Background(), wsID, userID, taskID, "delete", "task", &prev.Title, prev)
		JSON(w, http.StatusOK, map[string]string{"message": "task deleted"})
	}
}

func (h *Handler) ListTaskComments() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		taskID, err := uuid.Parse(chi.URLParam(r, "taskID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid task ID")
			return
		}
		var exists bool
		if err := h.db.GetContext(r.Context(), &exists,
			"SELECT EXISTS(SELECT 1 FROM tasks WHERE id = $1 AND workspace_id = $2 AND is_deleted = false)",
			taskID, wsID,
		); err != nil || !exists {
			Error(w, http.StatusNotFound, "task not found")
			return
		}
		var comments []model.TaskComment
		err = h.db.SelectContext(r.Context(), &comments,
			`SELECT * FROM task_comments WHERE task_id = $1 AND is_deleted = false
			 ORDER BY created_at`, taskID,
		)
		if err != nil {
			Error(w, http.StatusInternalServerError, "failed to list comments")
			return
		}
		if comments == nil {
			comments = []model.TaskComment{}
		}
		JSON(w, http.StatusOK, comments)
	}
}

func (h *Handler) CreateTaskComment() http.HandlerFunc {
	type request struct {
		Content string `json:"content"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())
		taskID, err := uuid.Parse(chi.URLParam(r, "taskID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid task ID")
			return
		}

		var exists bool
		if err := h.db.GetContext(r.Context(), &exists,
			"SELECT EXISTS(SELECT 1 FROM tasks WHERE id = $1 AND workspace_id = $2 AND is_deleted = false)",
			taskID, wsID,
		); err != nil || !exists {
			Error(w, http.StatusNotFound, "task not found")
			return
		}

		var req request
		if err := decode(r, &req); err != nil || req.Content == "" {
			Error(w, http.StatusBadRequest, "content is required")
			return
		}

		var comment model.TaskComment
		err = h.db.GetContext(r.Context(), &comment,
			`INSERT INTO task_comments (task_id, user_id, content)
			 VALUES ($1, $2, $3) RETURNING *`,
			taskID, userID, req.Content,
		)
		if err != nil {
			Error(w, http.StatusInternalServerError, "failed to create comment")
			return
		}
		JSON(w, http.StatusCreated, comment)
	}
}

func itoa(i int) string {
	return strconv.Itoa(i)
}
