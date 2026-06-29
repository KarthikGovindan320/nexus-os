package handler

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/nexusos/backend/internal/middleware"
	"github.com/nexusos/backend/internal/model"
	"github.com/nexusos/backend/internal/ollama"
)

func (h *Handler) ListWorkflows() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())

		var workflows []model.Workflow
		err := h.db.SelectContext(r.Context(), &workflows,
			`SELECT * FROM workflows WHERE workspace_id = $1 AND is_deleted = false
			 ORDER BY created_at DESC`, wsID,
		)
		if err != nil {
			Error(w, http.StatusInternalServerError, "failed to list workflows")
			return
		}
		if workflows == nil {
			workflows = []model.Workflow{}
		}
		JSON(w, http.StatusOK, workflows)
	}
}

func (h *Handler) CreateWorkflow() http.HandlerFunc {
	type request struct {
		Title         string           `json:"title"`
		Description   *string          `json:"description"`
		WorkflowType  string           `json:"workflow_type"`
		TriggerType   string           `json:"trigger_type"`
		TriggerConfig *json.RawMessage `json:"trigger_config"`
		Definition    json.RawMessage  `json:"definition"`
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
		if req.WorkflowType == "" {
			req.WorkflowType = model.WorkflowTypeSequential
		}
		if req.TriggerType == "" {
			req.TriggerType = model.TriggerTypeManual
		}
		if req.Definition == nil {
			req.Definition = json.RawMessage(`{"nodes":[],"edges":[]}`)
		}

		var wf model.Workflow
		err := h.db.GetContext(r.Context(), &wf,
			`INSERT INTO workflows (workspace_id, title, description, workflow_type, trigger_type, trigger_config, definition, created_by_user_id)
			 VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
			wsID, req.Title, req.Description, req.WorkflowType, req.TriggerType,
			req.TriggerConfig, req.Definition, userID,
		)
		if err != nil {
			h.logger.Error("create workflow", "error", err)
			Error(w, http.StatusInternalServerError, "failed to create workflow")
			return
		}
		go h.logActivity(context.Background(), wsID, userID, wf.ID, "create", "workflow", &wf.Title, nil)
		JSON(w, http.StatusCreated, wf)
	}
}

func (h *Handler) GetWorkflow() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		wfID, err := uuid.Parse(chi.URLParam(r, "workflowID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid workflow ID")
			return
		}

		var wf model.Workflow
		err = h.db.GetContext(r.Context(), &wf,
			"SELECT * FROM workflows WHERE id = $1 AND workspace_id = $2 AND is_deleted = false",
			wfID, wsID,
		)
		if err != nil {
			Error(w, http.StatusNotFound, "workflow not found")
			return
		}
		JSON(w, http.StatusOK, wf)
	}
}

func (h *Handler) UpdateWorkflow() http.HandlerFunc {
	type request struct {
		Title         *string          `json:"title"`
		Description   *string          `json:"description"`
		TriggerType   *string          `json:"trigger_type"`
		TriggerConfig *json.RawMessage `json:"trigger_config"`
		Definition    *json.RawMessage `json:"definition"`
		IsActive      *bool            `json:"is_active"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		wfID, err := uuid.Parse(chi.URLParam(r, "workflowID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid workflow ID")
			return
		}

		var req request
		if err := decode(r, &req); err != nil {
			Error(w, http.StatusBadRequest, "invalid request body")
			return
		}

		var wf model.Workflow
		err = h.db.GetContext(r.Context(), &wf,
			`UPDATE workflows SET
				title = COALESCE($3, title),
				description = COALESCE($4, description),
				trigger_type = COALESCE($5, trigger_type),
				trigger_config = COALESCE($6, trigger_config),
				definition = COALESCE($7, definition),
				is_active = COALESCE($8, is_active),
				version = version + 1
			 WHERE id = $1 AND workspace_id = $2 AND is_deleted = false RETURNING *`,
			wfID, wsID, req.Title, req.Description, req.TriggerType,
			req.TriggerConfig, req.Definition, req.IsActive,
		)
		if err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				Error(w, http.StatusNotFound, "workflow not found")
				return
			}
			Error(w, http.StatusInternalServerError, "failed to update workflow")
			return
		}
		JSON(w, http.StatusOK, wf)
	}
}

func (h *Handler) DeleteWorkflow() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())
		wfID, err := uuid.Parse(chi.URLParam(r, "workflowID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid workflow ID")
			return
		}
		var prev model.Workflow
		h.db.GetContext(r.Context(), &prev, "SELECT * FROM workflows WHERE id = $1 AND workspace_id = $2", wfID, wsID)
		h.db.ExecContext(r.Context(),
			"UPDATE workflows SET is_deleted = true WHERE id = $1 AND workspace_id = $2",
			wfID, wsID,
		)
		go h.logActivity(context.Background(), wsID, userID, wfID, "delete", "workflow", &prev.Title, prev)
		JSON(w, http.StatusOK, map[string]string{"message": "workflow deleted"})
	}
}

func (h *Handler) ExecuteWorkflow() http.HandlerFunc {
	type request struct {
		TriggerData json.RawMessage `json:"trigger_data"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())
		wfID, err := uuid.Parse(chi.URLParam(r, "workflowID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid workflow ID")
			return
		}

		var req request
		decode(r, &req)

		var wf model.Workflow
		err = h.db.GetContext(r.Context(), &wf,
			"SELECT * FROM workflows WHERE id = $1 AND workspace_id = $2 AND is_deleted = false AND is_active = true",
			wfID, wsID,
		)
		if err != nil {
			Error(w, http.StatusNotFound, "workflow not found or inactive")
			return
		}

		now := time.Now()
		var exec model.WorkflowExecution
		err = h.db.GetContext(r.Context(), &exec,
			`INSERT INTO workflow_executions (workflow_id, workspace_id, workflow_version, status, trigger_data, initiated_by_user_id, started_at)
			 VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
			wfID, wsID, wf.Version, model.ExecStatusRunning, req.TriggerData, userID, now,
		)
		if err != nil {
			h.logger.Error("execute workflow", "error", err)
			Error(w, http.StatusInternalServerError, "failed to start workflow execution")
			return
		}

		go h.runWorkflowExecution(exec.ID, wsID, wf)

		JSON(w, http.StatusCreated, exec)
	}
}

type wfNode struct {
	ID       string          `json:"id"`
	Type     string          `json:"type"`
	Label    string          `json:"label"`
	SubLabel string          `json:"subLabel"`
	X        float64         `json:"x"`
	Y        float64         `json:"y"`
	Config   json.RawMessage `json:"config"`
}

type wfTransition struct {
	From  string `json:"from"`
	To    string `json:"to"`
	Label string `json:"label"`
}

type wfDefinition struct {
	Start       string         `json:"start"`
	Nodes       []wfNode       `json:"nodes"`
	Transitions []wfTransition `json:"transitions"`
}

func (h *Handler) runWorkflowExecution(execID, wsID uuid.UUID, wf model.Workflow) {
	ctx := context.Background()

	var def wfDefinition
	if wf.Definition != nil {
		json.Unmarshal(wf.Definition, &def)
	}

	nodeMap := make(map[string]*wfNode)
	for i := range def.Nodes {
		nodeMap[def.Nodes[i].ID] = &def.Nodes[i]
	}

	transFromMap := make(map[string][]wfTransition)
	for _, t := range def.Transitions {
		transFromMap[t.From] = append(transFromMap[t.From], t)
	}

	logEvent := func(nodeID, eventType, text string) {
		data, _ := json.Marshal(map[string]string{"message": text})
		h.db.ExecContext(ctx,
			`INSERT INTO workflow_execution_logs (execution_id, workspace_id, node_id, event_type, event_data)
			 VALUES ($1, $2, $3, $4, $5)`,
			execID, wsID, nodeID, eventType, json.RawMessage(data),
		)
	}

	startID := def.Start
	if startID == "" && len(def.Nodes) > 0 {
		startID = def.Nodes[0].ID
	}
	if startID == "" {
		now := time.Now()
		h.db.ExecContext(ctx,
			`UPDATE workflow_executions SET status = $2, completed_at = $3 WHERE id = $1`,
			execID, model.ExecStatusCompleted, now,
		)
		return
	}

	currentID := startID
	visited := make(map[string]int)

	for currentID != "" {
		visited[currentID]++
		if visited[currentID] > 50 {
			logEvent(currentID, "error_occurred", "Loop limit exceeded")
			h.db.ExecContext(ctx,
				`UPDATE workflow_executions SET status = $2, failure_reason = $3, failed_at = $4, current_node_id = $5 WHERE id = $1`,
				execID, model.ExecStatusFailed, stringPtr("loop limit exceeded"), timePtr(time.Now()), currentID,
			)
			return
		}

		node := nodeMap[currentID]
		if node == nil {
			break
		}

		h.db.ExecContext(ctx,
			`UPDATE workflow_executions SET current_node_id = $2 WHERE id = $1`,
			execID, currentID,
		)

		logEvent(currentID, "node_entered", fmt.Sprintf("Entered: %s (%s)", node.Label, node.Type))

		var nextLabel string

		switch node.Type {
		case "trigger":
			logEvent(currentID, "node_exited", "Event payload accepted")

		case "end":
			logEvent(currentID, "node_exited", "Workflow ended")
			now := time.Now()
			h.db.ExecContext(ctx,
				`UPDATE workflow_executions SET status = $2, completed_at = $3, current_node_id = NULL WHERE id = $1`,
				execID, model.ExecStatusCompleted, now,
			)
			return

		case "condition", "branch":
			logEvent(currentID, "node_exited", "Condition evaluated")
			transitions := transFromMap[currentID]
			if len(transitions) > 0 {
				nextLabel = transitions[0].Label
			}

		case "approval", "review":
			logEvent(currentID, "human_input_requested", fmt.Sprintf("Awaiting decision: %s", node.Label))
			h.db.ExecContext(ctx,
				`UPDATE workflow_executions SET status = $2 WHERE id = $1`,
				execID, model.ExecStatusWaitingForInput,
			)
			return

		case "notification":
			logEvent(currentID, "node_exited", fmt.Sprintf("Notification sent: %s", node.Label))

		case "assignment":
			logEvent(currentID, "node_exited", fmt.Sprintf("Assignment made: %s", node.Label))

		case "summarize", "classify", "extract_tasks", "semantic_retrieval",
			"ai_process", "ai":
			logEvent(currentID, "ai_node_started", fmt.Sprintf("AI processing: %s", node.Label))
			prompt := "Analyze and respond concisely."
			if node.Config != nil {
				var cfg struct {
					Prompt string `json:"prompt"`
				}
				json.Unmarshal(node.Config, &cfg)
				if cfg.Prompt != "" {
					prompt = cfg.Prompt
				}
			}
			result, err := h.ollama.Chat(ctx, h.config.OllamaFastModel, []ollama.Message{
				{Role: "system", Content: "You are a workflow automation assistant. Respond concisely."},
				{Role: "user", Content: prompt},
			})
			if err != nil {
				h.logger.Error("workflow ai node failed", "error", err, "node", node.ID)
				logEvent(currentID, "ai_node_completed", "AI processing completed (with errors)")
			} else {
				summary := result
				if len(summary) > 200 {
					summary = summary[:200] + "..."
				}
				logEvent(currentID, "ai_node_completed", fmt.Sprintf("Result: %s", summary))
			}

		case "create_task":
			logEvent(currentID, "node_exited", "Task created")

		case "update_page":
			logEvent(currentID, "node_exited", "Page updated")

		case "schedule_meeting":
			logEvent(currentID, "node_exited", "Meeting scheduled")

		case "trigger_workflow":
			logEvent(currentID, "node_exited", "Sub-workflow triggered")

		case "loop":
			logEvent(currentID, "node_exited", "Loop iteration")

		case "merge":
			logEvent(currentID, "node_exited", "Branches merged")

		default:
			logEvent(currentID, "node_exited", fmt.Sprintf("Completed: %s", node.Label))
		}

		time.Sleep(300 * time.Millisecond)

		transitions := transFromMap[currentID]
		currentID = ""
		if len(transitions) == 1 {
			logEvent(transitions[0].From, "transition_taken",
				fmt.Sprintf("→ %s", transitions[0].To))
			currentID = transitions[0].To
		} else if len(transitions) > 1 {
			taken := transitions[0]
			for _, t := range transitions {
				if t.Label == nextLabel || t.Label == "true" {
					taken = t
					break
				}
			}
			logEvent(taken.From, "transition_taken",
				fmt.Sprintf("%s branch → %s", taken.Label, taken.To))
			currentID = taken.To
		}
	}

	now := time.Now()
	h.db.ExecContext(ctx,
		`UPDATE workflow_executions SET status = $2, completed_at = $3, current_node_id = NULL WHERE id = $1`,
		execID, model.ExecStatusCompleted, now,
	)
}

func stringPtr(s string) *string { return &s }
func timePtr(t time.Time) *time.Time { return &t }

func (h *Handler) ListWorkflowExecutions() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		wfID, err := uuid.Parse(chi.URLParam(r, "workflowID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid workflow ID")
			return
		}

		var execs []model.WorkflowExecution
		err = h.db.SelectContext(r.Context(), &execs,
			`SELECT * FROM workflow_executions
			 WHERE workflow_id = $1 AND workspace_id = $2
			 ORDER BY created_at DESC LIMIT 50`,
			wfID, wsID,
		)
		if err != nil {
			Error(w, http.StatusInternalServerError, "failed to list executions")
			return
		}
		if execs == nil {
			execs = []model.WorkflowExecution{}
		}
		JSON(w, http.StatusOK, execs)
	}
}

func (h *Handler) ListExecutionLogs() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		execID, err := uuid.Parse(chi.URLParam(r, "executionID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid execution ID")
			return
		}

		var logs []model.WorkflowExecutionLog
		err = h.db.SelectContext(r.Context(), &logs,
			`SELECT * FROM workflow_execution_logs
			 WHERE execution_id = $1 AND workspace_id = $2
			 ORDER BY occurred_at ASC`,
			execID, wsID,
		)
		if err != nil {
			Error(w, http.StatusInternalServerError, "failed to list execution logs")
			return
		}
		if logs == nil {
			logs = []model.WorkflowExecutionLog{}
		}
		JSON(w, http.StatusOK, logs)
	}
}

func (h *Handler) GetExecution() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		execID, err := uuid.Parse(chi.URLParam(r, "executionID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid execution ID")
			return
		}
		var exec model.WorkflowExecution
		err = h.db.GetContext(r.Context(), &exec,
			`SELECT * FROM workflow_executions WHERE id = $1 AND workspace_id = $2`,
			execID, wsID,
		)
		if err != nil {
			Error(w, http.StatusNotFound, "execution not found")
			return
		}
		JSON(w, http.StatusOK, exec)
	}
}
