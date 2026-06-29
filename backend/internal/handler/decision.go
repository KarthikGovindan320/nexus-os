package handler

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/nexusos/backend/internal/middleware"
	"github.com/nexusos/backend/internal/model"
)

func (h *Handler) ListDecisions() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		status := r.URL.Query().Get("status")

		query := `SELECT * FROM decisions WHERE workspace_id = $1 AND is_deleted = false`
		args := []interface{}{wsID}
		argIdx := 2

		if status != "" {
			query += " AND status = $" + itoa(argIdx)
			args = append(args, status)
		}
		query += " ORDER BY decided_at DESC"

		var decisions []model.Decision
		err := h.db.SelectContext(r.Context(), &decisions, query, args...)
		if err != nil {
			Error(w, http.StatusInternalServerError, "failed to list decisions")
			return
		}
		if decisions == nil {
			decisions = []model.Decision{}
		}
		JSON(w, http.StatusOK, decisions)
	}
}

func (h *Handler) CreateDecision() http.HandlerFunc {
	type request struct {
		Title                  string           `json:"title"`
		Summary                string           `json:"summary"`
		Rationale              *string          `json:"rationale"`
		AlternativesConsidered *json.RawMessage `json:"alternatives_considered"`
		SourceType             string           `json:"source_type"`
		SourceID               *uuid.UUID       `json:"source_id"`
		Participants           *json.RawMessage `json:"participants"`
		DecidedAt              *time.Time       `json:"decided_at"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())

		var req request
		if err := decode(r, &req); err != nil {
			Error(w, http.StatusBadRequest, "invalid request body")
			return
		}
		if req.Title == "" || req.Summary == "" {
			Error(w, http.StatusBadRequest, "title and summary are required")
			return
		}
		if req.SourceType == "" {
			req.SourceType = model.DecisionSourceManual
		}
		decidedAt := time.Now()
		if req.DecidedAt != nil {
			decidedAt = *req.DecidedAt
		}

		participants := json.RawMessage(`[]`)
		if req.Participants != nil {
			participants = *req.Participants
		}

		var decision model.Decision
		err := h.db.GetContext(r.Context(), &decision,
			`INSERT INTO decisions (workspace_id, title, summary, rationale, alternatives_considered, source_type, source_id, participants, decided_at, created_by_user_id)
			 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
			wsID, req.Title, req.Summary, req.Rationale, req.AlternativesConsidered,
			req.SourceType, req.SourceID, participants, decidedAt, userID,
		)
		if err != nil {
			h.logger.Error("create decision", "error", err)
			Error(w, http.StatusInternalServerError, "failed to create decision")
			return
		}
		go h.logActivity(context.Background(), wsID, userID, decision.ID, "create", "decision", &decision.Title, nil)
		JSON(w, http.StatusCreated, decision)
	}
}

func (h *Handler) GetDecision() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		dID, err := uuid.Parse(chi.URLParam(r, "decisionID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid decision ID")
			return
		}

		var decision model.Decision
		err = h.db.GetContext(r.Context(), &decision,
			"SELECT * FROM decisions WHERE id = $1 AND workspace_id = $2 AND is_deleted = false",
			dID, wsID,
		)
		if err != nil {
			Error(w, http.StatusNotFound, "decision not found")
			return
		}

		var links []model.DecisionLink
		h.db.SelectContext(r.Context(), &links,
			"SELECT * FROM decision_links WHERE decision_id = $1 ORDER BY created_at", dID,
		)
		if links == nil {
			links = []model.DecisionLink{}
		}

		JSON(w, http.StatusOK, map[string]interface{}{
			"decision": decision,
			"links":    links,
		})
	}
}

func (h *Handler) UpdateDecision() http.HandlerFunc {
	type request struct {
		Title                  *string          `json:"title"`
		Summary                *string          `json:"summary"`
		Rationale              *string          `json:"rationale"`
		AlternativesConsidered *json.RawMessage `json:"alternatives_considered"`
		Status                 *string          `json:"status"`
		Participants           *json.RawMessage `json:"participants"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		dID, err := uuid.Parse(chi.URLParam(r, "decisionID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid decision ID")
			return
		}

		var req request
		if err := decode(r, &req); err != nil {
			Error(w, http.StatusBadRequest, "invalid request body")
			return
		}

		var decision model.Decision
		err = h.db.GetContext(r.Context(), &decision,
			`UPDATE decisions SET
				title = COALESCE($3, title),
				summary = COALESCE($4, summary),
				rationale = COALESCE($5, rationale),
				alternatives_considered = COALESCE($6, alternatives_considered),
				status = COALESCE($7, status),
				participants = COALESCE($8, participants)
			 WHERE id = $1 AND workspace_id = $2 AND is_deleted = false RETURNING *`,
			dID, wsID, req.Title, req.Summary, req.Rationale,
			req.AlternativesConsidered, req.Status, req.Participants,
		)
		if err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				Error(w, http.StatusNotFound, "decision not found")
				return
			}
			Error(w, http.StatusInternalServerError, "failed to update decision")
			return
		}
		JSON(w, http.StatusOK, decision)
	}
}

func (h *Handler) DeleteDecision() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())
		dID, err := uuid.Parse(chi.URLParam(r, "decisionID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid decision ID")
			return
		}
		var prev model.Decision
		h.db.GetContext(r.Context(), &prev, "SELECT * FROM decisions WHERE id = $1 AND workspace_id = $2", dID, wsID)
		h.db.ExecContext(r.Context(),
			"UPDATE decisions SET is_deleted = true WHERE id = $1 AND workspace_id = $2",
			dID, wsID,
		)
		go h.logActivity(context.Background(), wsID, userID, dID, "delete", "decision", &prev.Title, prev)
		JSON(w, http.StatusOK, map[string]string{"message": "decision deleted"})
	}
}

func (h *Handler) CreateDecisionLink() http.HandlerFunc {
	type request struct {
		EntityType string    `json:"entity_type"`
		EntityID   uuid.UUID `json:"entity_id"`
		LinkType   string    `json:"link_type"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())
		dID, err := uuid.Parse(chi.URLParam(r, "decisionID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid decision ID")
			return
		}

		var exists bool
		if err := h.db.GetContext(r.Context(), &exists,
			"SELECT EXISTS(SELECT 1 FROM decisions WHERE id = $1 AND workspace_id = $2 AND is_deleted = false)",
			dID, wsID,
		); err != nil || !exists {
			Error(w, http.StatusNotFound, "decision not found")
			return
		}

		var req request
		if err := decode(r, &req); err != nil {
			Error(w, http.StatusBadRequest, "invalid request body")
			return
		}
		if req.EntityType == "" || req.LinkType == "" {
			Error(w, http.StatusBadRequest, "entity_type and link_type are required")
			return
		}

		var link model.DecisionLink
		err = h.db.GetContext(r.Context(), &link,
			`INSERT INTO decision_links (decision_id, entity_type, entity_id, link_type, created_by_user_id)
			 VALUES ($1, $2, $3, $4, $5) RETURNING *`,
			dID, req.EntityType, req.EntityID, req.LinkType, userID,
		)
		if err != nil {
			h.logger.Error("create decision link", "error", err)
			Error(w, http.StatusInternalServerError, "failed to create link")
			return
		}
		JSON(w, http.StatusCreated, link)
	}
}

func (h *Handler) DeleteDecisionLink() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		dID, err := uuid.Parse(chi.URLParam(r, "decisionID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid decision ID")
			return
		}
		linkID, err := uuid.Parse(chi.URLParam(r, "linkID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid link ID")
			return
		}

		var exists bool
		if err := h.db.GetContext(r.Context(), &exists,
			"SELECT EXISTS(SELECT 1 FROM decisions WHERE id = $1 AND workspace_id = $2 AND is_deleted = false)",
			dID, wsID,
		); err != nil || !exists {
			Error(w, http.StatusNotFound, "decision not found")
			return
		}

		h.db.ExecContext(r.Context(),
			"DELETE FROM decision_links WHERE id = $1 AND decision_id = $2",
			linkID, dID,
		)
		JSON(w, http.StatusOK, map[string]string{"message": "link deleted"})
	}
}
