package handler

import (
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/nexusos/backend/internal/middleware"
	"github.com/nexusos/backend/internal/model"
)

func (h *Handler) ListNotifications() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())

		page, perPage := paginationParams(r)
		offset := (page - 1) * perPage

		var total int
		h.db.GetContext(r.Context(), &total,
			"SELECT COUNT(*) FROM notifications WHERE workspace_id = $1 AND user_id = $2",
			wsID, userID,
		)

		var notifications []model.NotificationWithActor
		err := h.db.SelectContext(r.Context(), &notifications,
			`SELECT n.*, u.display_name AS actor_display_name, u.avatar_color AS actor_avatar_color
			 FROM notifications n
			 LEFT JOIN users u ON n.actor_user_id = u.id
			 WHERE n.workspace_id = $1 AND n.user_id = $2
			 ORDER BY n.created_at DESC
			 LIMIT $3 OFFSET $4`,
			wsID, userID, perPage, offset,
		)
		if err != nil {
			Error(w, http.StatusInternalServerError, "failed to list notifications")
			return
		}
		if notifications == nil {
			notifications = []model.NotificationWithActor{}
		}

		JSON(w, http.StatusOK, PaginatedResponse{
			Data:       notifications,
			TotalCount: total,
			Page:       page,
			PerPage:    perPage,
		})
	}
}

func (h *Handler) MarkNotificationRead() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())
		notifID, err := uuid.Parse(chi.URLParam(r, "notificationID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid notification ID")
			return
		}

		now := time.Now()
		result, err := h.db.ExecContext(r.Context(),
			`UPDATE notifications SET is_read = true, read_at = $4
			 WHERE id = $1 AND workspace_id = $2 AND user_id = $3`,
			notifID, wsID, userID, now,
		)
		if err != nil {
			Error(w, http.StatusInternalServerError, "failed to mark notification as read")
			return
		}
		rows, _ := result.RowsAffected()
		if rows == 0 {
			Error(w, http.StatusNotFound, "notification not found")
			return
		}
		JSON(w, http.StatusOK, map[string]string{"message": "notification marked as read"})
	}
}

func (h *Handler) MarkAllNotificationsRead() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())

		now := time.Now()
		h.db.ExecContext(r.Context(),
			`UPDATE notifications SET is_read = true, read_at = $3
			 WHERE workspace_id = $1 AND user_id = $2 AND is_read = false`,
			wsID, userID, now,
		)
		JSON(w, http.StatusOK, map[string]string{"message": "all notifications marked as read"})
	}
}
