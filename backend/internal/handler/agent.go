package handler

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/nexusos/backend/internal/middleware"
	"github.com/nexusos/backend/internal/model"
	"github.com/nexusos/backend/internal/ollama"
)

func (h *Handler) ListAgents() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())

		var agents []model.AIAgent
		err := h.db.SelectContext(r.Context(), &agents,
			`SELECT * FROM ai_agents WHERE workspace_id = $1
			 ORDER BY created_at DESC`, wsID,
		)
		if err != nil {
			Error(w, http.StatusInternalServerError, "failed to list agents")
			return
		}
		if agents == nil {
			agents = []model.AIAgent{}
		}
		JSON(w, http.StatusOK, agents)
	}
}

func (h *Handler) CreateAgent() http.HandlerFunc {
	type request struct {
		Name               string           `json:"name"`
		AgentType          string           `json:"agent_type"`
		Description        *string          `json:"description"`
		Permissions        *json.RawMessage `json:"permissions"`
		EventSubscriptions *json.RawMessage `json:"event_subscriptions"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())

		var req request
		if err := decode(r, &req); err != nil {
			Error(w, http.StatusBadRequest, "invalid request body")
			return
		}
		if req.Name == "" {
			Error(w, http.StatusBadRequest, "name is required")
			return
		}
		if req.AgentType == "" {
			req.AgentType = model.AgentTypeAssistant
		}

		permissions := json.RawMessage(`{}`)
		if req.Permissions != nil {
			permissions = *req.Permissions
		}
		subscriptions := json.RawMessage(`[]`)
		if req.EventSubscriptions != nil {
			subscriptions = *req.EventSubscriptions
		}

		var agent model.AIAgent
		err := h.db.GetContext(r.Context(), &agent,
			`INSERT INTO ai_agents (workspace_id, name, agent_type, description, permissions, event_subscriptions, created_by_user_id)
			 VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
			wsID, req.Name, req.AgentType, req.Description, permissions, subscriptions, userID,
		)
		if err != nil {
			h.logger.Error("create agent", "error", err)
			Error(w, http.StatusInternalServerError, "failed to create agent")
			return
		}
		JSON(w, http.StatusCreated, agent)
	}
}

func (h *Handler) GetAgent() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		agentID, err := uuid.Parse(chi.URLParam(r, "agentID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid agent ID")
			return
		}

		var agent model.AIAgent
		err = h.db.GetContext(r.Context(), &agent,
			"SELECT * FROM ai_agents WHERE id = $1 AND workspace_id = $2",
			agentID, wsID,
		)
		if err != nil {
			Error(w, http.StatusNotFound, "agent not found")
			return
		}
		JSON(w, http.StatusOK, agent)
	}
}

func (h *Handler) UpdateAgent() http.HandlerFunc {
	type request struct {
		Name               *string          `json:"name"`
		Description        *string          `json:"description"`
		IsActive           *bool            `json:"is_active"`
		Permissions        *json.RawMessage `json:"permissions"`
		EventSubscriptions *json.RawMessage `json:"event_subscriptions"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		agentID, err := uuid.Parse(chi.URLParam(r, "agentID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid agent ID")
			return
		}

		var req request
		if err := decode(r, &req); err != nil {
			Error(w, http.StatusBadRequest, "invalid request body")
			return
		}

		var agent model.AIAgent
		err = h.db.GetContext(r.Context(), &agent,
			`UPDATE ai_agents SET
				name = COALESCE($3, name),
				description = COALESCE($4, description),
				is_active = COALESCE($5, is_active),
				permissions = COALESCE($6, permissions),
				event_subscriptions = COALESCE($7, event_subscriptions)
			 WHERE id = $1 AND workspace_id = $2 RETURNING *`,
			agentID, wsID, req.Name, req.Description, req.IsActive,
			req.Permissions, req.EventSubscriptions,
		)
		if err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				Error(w, http.StatusNotFound, "agent not found")
				return
			}
			Error(w, http.StatusInternalServerError, "failed to update agent")
			return
		}
		JSON(w, http.StatusOK, agent)
	}
}

func (h *Handler) DeleteAgent() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		agentID, err := uuid.Parse(chi.URLParam(r, "agentID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid agent ID")
			return
		}

		h.db.ExecContext(r.Context(),
			"DELETE FROM ai_agents WHERE id = $1 AND workspace_id = $2",
			agentID, wsID,
		)
		JSON(w, http.StatusOK, map[string]string{"message": "agent deleted"})
	}
}

func (h *Handler) ListAgentSuggestions() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		agentID, err := uuid.Parse(chi.URLParam(r, "agentID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid agent ID")
			return
		}

		status := r.URL.Query().Get("status")
		query := `SELECT * FROM ai_agent_suggestions WHERE agent_id = $1 AND workspace_id = $2`
		args := []interface{}{agentID, wsID}
		argIdx := 3

		if status != "" {
			query += " AND status = $" + itoa(argIdx)
			args = append(args, status)
		}
		query += " ORDER BY created_at DESC LIMIT 50"

		var suggestions []model.AIAgentSuggestion
		err = h.db.SelectContext(r.Context(), &suggestions, query, args...)
		if err != nil {
			Error(w, http.StatusInternalServerError, "failed to list suggestions")
			return
		}
		if suggestions == nil {
			suggestions = []model.AIAgentSuggestion{}
		}
		JSON(w, http.StatusOK, suggestions)
	}
}

func (h *Handler) AcceptSuggestion() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())
		suggestionID, err := uuid.Parse(chi.URLParam(r, "suggestionID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid suggestion ID")
			return
		}

		now := time.Now()
		var suggestion model.AIAgentSuggestion
		err = h.db.GetContext(r.Context(), &suggestion,
			`UPDATE ai_agent_suggestions SET status = $3, accepted_by_user_id = $4, accepted_at = $5
			 WHERE id = $1 AND workspace_id = $2 AND status = 'pending' RETURNING *`,
			suggestionID, wsID, model.SuggestionStatusAccepted, userID, now,
		)
		if err != nil {
			Error(w, http.StatusNotFound, "suggestion not found or already processed")
			return
		}
		JSON(w, http.StatusOK, suggestion)
	}
}

func (h *Handler) DismissSuggestion() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		suggestionID, err := uuid.Parse(chi.URLParam(r, "suggestionID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid suggestion ID")
			return
		}

		now := time.Now()
		var suggestion model.AIAgentSuggestion
		err = h.db.GetContext(r.Context(), &suggestion,
			`UPDATE ai_agent_suggestions SET status = $3, dismissed_at = $4
			 WHERE id = $1 AND workspace_id = $2 AND status = 'pending' RETURNING *`,
			suggestionID, wsID, model.SuggestionStatusDismissed, now,
		)
		if err != nil {
			Error(w, http.StatusNotFound, "suggestion not found or already processed")
			return
		}
		JSON(w, http.StatusOK, suggestion)
	}
}

func (h *Handler) RunAgent() http.HandlerFunc {
	type ollamaSuggestion struct {
		Type      string `json:"type"`
		Title     string `json:"title"`
		Reasoning string `json:"reasoning"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		agentID, err := uuid.Parse(chi.URLParam(r, "agentID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid agent ID")
			return
		}

		var agent model.AIAgent
		err = h.db.GetContext(r.Context(), &agent,
			"SELECT * FROM ai_agents WHERE id = $1 AND workspace_id = $2",
			agentID, wsID,
		)
		if err != nil {
			Error(w, http.StatusNotFound, "agent not found")
			return
		}

		var pages []struct {
			Title       string  `db:"title"`
			ContentText *string `db:"content_text"`
			UpdatedAt   string  `db:"updated_at"`
		}
		h.db.SelectContext(r.Context(), &pages,
			`SELECT title, content_text, updated_at::text FROM pages
			 WHERE workspace_id = $1 AND is_deleted = false
			 ORDER BY updated_at DESC LIMIT 20`, wsID,
		)

		var tasks []struct {
			Title    string  `db:"title"`
			Status   string  `db:"status"`
			Priority *string `db:"priority"`
			DueDate  *string `db:"due_date"`
		}
		h.db.SelectContext(r.Context(), &tasks,
			`SELECT title, status, priority, due_date::text FROM tasks
			 WHERE workspace_id = $1 AND is_deleted = false
			 ORDER BY updated_at DESC LIMIT 30`, wsID,
		)

		var contextParts []string
		contextParts = append(contextParts, fmt.Sprintf("=== PAGES (%d) ===", len(pages)))
		for _, p := range pages {
			snippet := ""
			if p.ContentText != nil && len(*p.ContentText) > 300 {
				snippet = (*p.ContentText)[:300]
			} else if p.ContentText != nil {
				snippet = *p.ContentText
			}
			contextParts = append(contextParts, fmt.Sprintf("- \"%s\" (updated %s): %s", p.Title, p.UpdatedAt, snippet))
		}
		contextParts = append(contextParts, fmt.Sprintf("\n=== TASKS (%d) ===", len(tasks)))
		for _, t := range tasks {
			pri := "none"
			if t.Priority != nil {
				pri = *t.Priority
			}
			due := "no due date"
			if t.DueDate != nil {
				due = "due " + *t.DueDate
			}
			contextParts = append(contextParts, fmt.Sprintf("- \"%s\" [%s, priority: %s, %s]", t.Title, t.Status, pri, due))
		}
		workspaceContext := strings.Join(contextParts, "\n")

		systemPrompts := map[string]string{
			"documentation": `You are a Documentation Agent. Analyze the workspace pages and suggest: pages that seem stale or outdated, missing documentation, pages with duplicate content, and pages that could be merged or reorganized.`,
			"planning":      `You are a Planning Agent. Analyze workspace tasks and suggest: overdue or at-risk tasks, tasks missing priority or due dates, potential blockers, and workload imbalances.`,
			"research":      `You are a Research Agent. Analyze the workspace content and suggest: related topics that could be explored, knowledge gaps, connections between pages that aren't linked, and external resources to investigate.`,
			"qa":            `You are a QA Agent. Analyze the workspace and suggest: inconsistencies between pages and tasks, specs missing acceptance criteria, incomplete task descriptions, and potential quality issues.`,
		}

		systemPrompt, ok := systemPrompts[agent.AgentType]
		if !ok {
			systemPrompt = `You are an AI Assistant Agent. Analyze the workspace content and suggest useful improvements, optimizations, and actions.`
		}

		systemPrompt += `

Return a JSON array of suggestions. Each suggestion must have:
- "type": one of "content_update", "new_page", "task_action", "reorganize", "review_needed"
- "title": short actionable title (under 80 chars)
- "reasoning": 1-2 sentences explaining why

Return between 1 and 5 suggestions. Return ONLY the JSON array, nothing else.`

		messages := []ollama.Message{
			{Role: "system", Content: systemPrompt},
			{Role: "user", Content: workspaceContext},
		}

		reply, err := h.ollama.Chat(r.Context(), h.config.OllamaDefaultModel, messages)
		if err != nil {
			h.logger.Error("agent run ollama failed", "error", err, "agent", agent.Name)
			Error(w, http.StatusServiceUnavailable, "AI model unavailable: "+err.Error())
			return
		}

		reply = strings.TrimSpace(reply)
		if idx := strings.Index(reply, "["); idx >= 0 {
			reply = reply[idx:]
		}
		if idx := strings.LastIndex(reply, "]"); idx >= 0 {
			reply = reply[:idx+1]
		}

		var parsed []ollamaSuggestion
		if err := json.Unmarshal([]byte(reply), &parsed); err != nil {
			h.logger.Error("agent parse suggestions failed", "error", err, "raw", reply)
			Error(w, http.StatusInternalServerError, "Failed to parse AI suggestions")
			return
		}

		var inserted []model.AIAgentSuggestion
		for _, s := range parsed {
			if s.Title == "" {
				continue
			}
			sugType := s.Type
			if sugType == "" {
				sugType = "review_needed"
			}
			var sug model.AIAgentSuggestion
			err := h.db.GetContext(r.Context(), &sug,
				`INSERT INTO ai_agent_suggestions (agent_id, workspace_id, suggestion_type, title, reasoning, status)
				 VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
				agentID, wsID, sugType, s.Title, s.Reasoning, model.SuggestionStatusPending,
			)
			if err != nil {
				h.logger.Error("insert suggestion", "error", err)
				continue
			}
			inserted = append(inserted, sug)
		}

		h.db.ExecContext(r.Context(),
			"UPDATE ai_agents SET last_active_at = now() WHERE id = $1", agentID,
		)

		JSON(w, http.StatusOK, map[string]interface{}{
			"suggestions_created": len(inserted),
			"suggestions":        inserted,
		})
	}
}
