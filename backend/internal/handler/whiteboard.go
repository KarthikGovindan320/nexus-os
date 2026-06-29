package handler

import (
	"database/sql"
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/nexusos/backend/internal/middleware"
	"github.com/nexusos/backend/internal/model"
)

func (h *Handler) ListWhiteboards() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())

		var whiteboards []model.Whiteboard
		err := h.db.SelectContext(r.Context(), &whiteboards,
			`SELECT id, workspace_id, title, thumbnail_url, associated_page_id, created_by_user_id, created_at, updated_at, is_deleted
			 FROM whiteboards WHERE workspace_id = $1 AND is_deleted = false
			 ORDER BY updated_at DESC`, wsID,
		)
		if err != nil {
			Error(w, http.StatusInternalServerError, "failed to list whiteboards")
			return
		}
		if whiteboards == nil {
			whiteboards = []model.Whiteboard{}
		}
		JSON(w, http.StatusOK, whiteboards)
	}
}

func (h *Handler) CreateWhiteboard() http.HandlerFunc {
	type request struct {
		Title            string     `json:"title"`
		AssociatedPageID *uuid.UUID `json:"associated_page_id"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())

		var req request
		decode(r, &req)
		if req.Title == "" {
			req.Title = "Untitled Whiteboard"
		}

		var wb model.Whiteboard
		err := h.db.GetContext(r.Context(), &wb,
			`INSERT INTO whiteboards (workspace_id, title, associated_page_id, created_by_user_id)
			 VALUES ($1, $2, $3, $4) RETURNING id, workspace_id, title, thumbnail_url, associated_page_id, created_by_user_id, created_at, updated_at, is_deleted`,
			wsID, req.Title, req.AssociatedPageID, userID,
		)
		if err != nil {
			h.logger.Error("create whiteboard", "error", err)
			Error(w, http.StatusInternalServerError, "failed to create whiteboard")
			return
		}
		JSON(w, http.StatusCreated, wb)
	}
}

func (h *Handler) GetWhiteboard() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		wbID, err := uuid.Parse(chi.URLParam(r, "whiteboardID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid whiteboard ID")
			return
		}

		var wb model.Whiteboard
		err = h.db.GetContext(r.Context(), &wb,
			`SELECT * FROM whiteboards WHERE id = $1 AND workspace_id = $2 AND is_deleted = false`,
			wbID, wsID,
		)
		if err != nil {
			Error(w, http.StatusNotFound, "whiteboard not found")
			return
		}
		JSON(w, http.StatusOK, wb)
	}
}

func (h *Handler) UpdateWhiteboard() http.HandlerFunc {
	type request struct {
		Title        *string `json:"title"`
		CRDTState    *string `json:"crdt_state"`
		ThumbnailURL *string `json:"thumbnail_url"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		wbID, err := uuid.Parse(chi.URLParam(r, "whiteboardID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid whiteboard ID")
			return
		}

		var req request
		if err := decode(r, &req); err != nil {
			Error(w, http.StatusBadRequest, "invalid request body")
			return
		}

		var crdtBytes []byte
		if req.CRDTState != nil {
			crdtBytes = []byte(*req.CRDTState)
		}

		var wb model.Whiteboard
		err = h.db.GetContext(r.Context(), &wb,
			`UPDATE whiteboards SET
				title = COALESCE($3, title),
				crdt_state = COALESCE($4, crdt_state),
				thumbnail_url = COALESCE($5, thumbnail_url)
			 WHERE id = $1 AND workspace_id = $2 AND is_deleted = false RETURNING *`,
			wbID, wsID, req.Title, crdtBytes, req.ThumbnailURL,
		)
		if err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				Error(w, http.StatusNotFound, "whiteboard not found")
				return
			}
			Error(w, http.StatusInternalServerError, "failed to update whiteboard")
			return
		}
		JSON(w, http.StatusOK, wb)
	}
}

func (h *Handler) DeleteWhiteboard() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		wbID, err := uuid.Parse(chi.URLParam(r, "whiteboardID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid whiteboard ID")
			return
		}

		h.db.ExecContext(r.Context(),
			"UPDATE whiteboards SET is_deleted = true WHERE id = $1 AND workspace_id = $2",
			wbID, wsID,
		)
		JSON(w, http.StatusOK, map[string]string{"message": "whiteboard deleted"})
	}
}
