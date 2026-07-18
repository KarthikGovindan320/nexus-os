package handler

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"path/filepath"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/minio/minio-go/v7"
	"github.com/nexusos/backend/internal/claudecode"
	"github.com/nexusos/backend/internal/middleware"
	"github.com/nexusos/backend/internal/model"
	"github.com/nexusos/backend/internal/ollama"
)


func (h *Handler) gatherWorkspaceContext(ctx context.Context, wsID uuid.UUID) string {
	var sb strings.Builder

	// Pages
	type pageRow struct {
		Title       string  `db:"title"`
		ContentText *string `db:"content_text"`
	}
	var pages []pageRow
	h.db.SelectContext(ctx, &pages,
		"SELECT title, content_text FROM pages WHERE workspace_id = $1 AND is_deleted = false ORDER BY updated_at DESC LIMIT 50", wsID)
	if len(pages) > 0 {
		sb.WriteString("=== PAGES ===\n")
		for _, p := range pages {
			sb.WriteString("- ")
			sb.WriteString(p.Title)
			if p.ContentText != nil && len(*p.ContentText) > 0 {
				text := *p.ContentText
				if len(text) > 500 {
					text = text[:500] + "..."
				}
				sb.WriteString(": ")
				sb.WriteString(text)
			}
			sb.WriteString("\n")
		}
		sb.WriteString("\n")
	}

	// Tasks
	type taskRow struct {
		Title    string     `db:"title"`
		Status   string     `db:"status"`
		Priority string     `db:"priority"`
		DueDate  *time.Time `db:"due_date"`
		Assignee *string    `db:"assignee"`
	}
	var tasks []taskRow
	h.db.SelectContext(ctx, &tasks,
		`SELECT t.title, t.status, t.priority, t.due_date, u.display_name as assignee
		 FROM tasks t LEFT JOIN users u ON t.assignee_user_id = u.id
		 WHERE t.workspace_id = $1 AND t.is_deleted = false
		 ORDER BY t.updated_at DESC LIMIT 100`, wsID)
	if len(tasks) > 0 {
		sb.WriteString("=== TASKS ===\n")
		for _, t := range tasks {
			sb.WriteString(fmt.Sprintf("- [%s] %s (priority: %s)", t.Status, t.Title, t.Priority))
			if t.Assignee != nil {
				sb.WriteString(fmt.Sprintf(" assigned to %s", *t.Assignee))
			}
			if t.DueDate != nil {
				sb.WriteString(fmt.Sprintf(" due %s", t.DueDate.Format("2006-01-02")))
			}
			sb.WriteString("\n")
		}
		sb.WriteString("\n")
	}

	// Meetings
	type meetingRow struct {
		Title       string  `db:"title"`
		Status      string  `db:"status"`
		Mode        string  `db:"mode"`
		ScheduledAt string  `db:"scheduled_at"`
		Notes       string  `db:"notes"`
		ActionItems *string `db:"action_items_text"`
	}
	var meetings []meetingRow
	h.db.SelectContext(ctx, &meetings,
		`SELECT title, status, mode, scheduled_at::text as scheduled_at, notes,
		        action_items::text as action_items_text
		 FROM meetings WHERE workspace_id = $1 AND is_deleted = false
		 ORDER BY scheduled_at DESC LIMIT 30`, wsID)
	if len(meetings) > 0 {
		sb.WriteString("=== MEETINGS ===\n")
		for _, m := range meetings {
			sb.WriteString(fmt.Sprintf("- [%s] %s (%s, scheduled: %s)", m.Status, m.Title, m.Mode, m.ScheduledAt))
			if m.Notes != "" {
				notes := m.Notes
				if len(notes) > 200 {
					notes = notes[:200] + "..."
				}
				sb.WriteString(fmt.Sprintf("\n  Notes: %s", notes))
			}
			sb.WriteString("\n")
		}
		sb.WriteString("\n")
	}

	// Decisions
	type decisionRow struct {
		Title     string  `db:"title"`
		Summary   string  `db:"summary"`
		Status    string  `db:"status"`
		Rationale *string `db:"rationale"`
		DecidedAt string  `db:"decided_at"`
	}
	var decisions []decisionRow
	h.db.SelectContext(ctx, &decisions,
		`SELECT title, summary, status, rationale, decided_at::text as decided_at
		 FROM decisions WHERE workspace_id = $1 AND is_deleted = false
		 ORDER BY decided_at DESC LIMIT 30`, wsID)
	if len(decisions) > 0 {
		sb.WriteString("=== DECISIONS ===\n")
		for _, d := range decisions {
			sb.WriteString(fmt.Sprintf("- [%s] %s: %s (decided: %s)", d.Status, d.Title, d.Summary, d.DecidedAt))
			if d.Rationale != nil && *d.Rationale != "" {
				rationale := *d.Rationale
				if len(rationale) > 200 {
					rationale = rationale[:200] + "..."
				}
				sb.WriteString(fmt.Sprintf("\n  Rationale: %s", rationale))
			}
			sb.WriteString("\n")
		}
		sb.WriteString("\n")
	}

	// Workflows
	type workflowRow struct {
		Title        string `db:"title"`
		WorkflowType string `db:"workflow_type"`
		TriggerType  string `db:"trigger_type"`
		IsActive     bool   `db:"is_active"`
	}
	var workflows []workflowRow
	h.db.SelectContext(ctx, &workflows,
		`SELECT title, workflow_type, trigger_type, is_active
		 FROM workflows WHERE workspace_id = $1 AND is_deleted = false
		 ORDER BY updated_at DESC LIMIT 20`, wsID)
	if len(workflows) > 0 {
		sb.WriteString("=== WORKFLOWS ===\n")
		for _, w := range workflows {
			active := "active"
			if !w.IsActive {
				active = "inactive"
			}
			sb.WriteString(fmt.Sprintf("- %s (%s, trigger: %s, %s)\n", w.Title, w.WorkflowType, w.TriggerType, active))
		}
		sb.WriteString("\n")
	}

	// Knowledge Graph nodes
	type graphNodeRow struct {
		Label      string `db:"label"`
		EntityType string `db:"entity_type"`
	}
	var nodes []graphNodeRow
	h.db.SelectContext(ctx, &nodes,
		`SELECT label, entity_type FROM graph_nodes
		 WHERE workspace_id = $1 AND is_deleted = false
		 ORDER BY updated_at DESC LIMIT 50`, wsID)
	if len(nodes) > 0 {
		sb.WriteString("=== KNOWLEDGE GRAPH ===\n")
		for _, n := range nodes {
			sb.WriteString(fmt.Sprintf("- %s (%s)\n", n.Label, n.EntityType))
		}
		sb.WriteString("\n")
	}

	// Whiteboards
	type wbRow struct {
		Title string `db:"title"`
	}
	var wbs []wbRow
	h.db.SelectContext(ctx, &wbs,
		`SELECT title FROM whiteboards WHERE workspace_id = $1 AND is_deleted = false ORDER BY updated_at DESC LIMIT 20`, wsID)
	if len(wbs) > 0 {
		sb.WriteString("=== WHITEBOARDS ===\n")
		for _, w := range wbs {
			sb.WriteString(fmt.Sprintf("- %s\n", w.Title))
		}
		sb.WriteString("\n")
	}

	return sb.String()
}

func (h *Handler) getConversationFiles(ctx context.Context, convoID uuid.UUID) string {
	type fileRow struct {
		FileName    string `db:"file_name"`
		ContentText string `db:"content_text"`
	}
	var files []fileRow
	h.db.SelectContext(ctx, &files,
		`SELECT file_name, content_text FROM ai_conversation_files
		 WHERE conversation_id = $1 ORDER BY created_at`, convoID)
	if len(files) == 0 {
		return ""
	}
	var sb strings.Builder
	sb.WriteString("=== UPLOADED FILES ===\n")
	for _, f := range files {
		sb.WriteString(fmt.Sprintf("--- File: %s ---\n", f.FileName))
		text := f.ContentText
		if len(text) > 5000 {
			text = text[:5000] + "...(truncated)"
		}
		sb.WriteString(text)
		sb.WriteString("\n\n")
	}
	return sb.String()
}

func (h *Handler) ListConversations() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())

		var convos []model.AIConversation
		err := h.db.SelectContext(r.Context(), &convos,
			`SELECT * FROM ai_conversations
			 WHERE workspace_id = $1 AND user_id = $2 AND is_archived = false
			 ORDER BY updated_at DESC`,
			wsID, userID,
		)
		if err != nil {
			Error(w, http.StatusInternalServerError, "failed to list conversations")
			return
		}
		if convos == nil {
			convos = []model.AIConversation{}
		}
		JSON(w, http.StatusOK, convos)
	}
}

func (h *Handler) CreateConversation() http.HandlerFunc {
	type request struct {
		Title *string `json:"title"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())

		var req request
		decode(r, &req)

		var convo model.AIConversation
		err := h.db.GetContext(r.Context(), &convo,
			`INSERT INTO ai_conversations (workspace_id, user_id, title)
			 VALUES ($1, $2, $3) RETURNING *`,
			wsID, userID, req.Title,
		)
		if err != nil {
			Error(w, http.StatusInternalServerError, "failed to create conversation")
			return
		}
		JSON(w, http.StatusCreated, convo)
	}
}

func (h *Handler) GetConversation() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())
		convoID, err := uuid.Parse(chi.URLParam(r, "conversationID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid conversation ID")
			return
		}

		var convo model.AIConversation
		err = h.db.GetContext(r.Context(), &convo,
			"SELECT * FROM ai_conversations WHERE id = $1 AND workspace_id = $2 AND user_id = $3",
			convoID, wsID, userID,
		)
		if err != nil {
			Error(w, http.StatusNotFound, "conversation not found")
			return
		}
		JSON(w, http.StatusOK, convo)
	}
}

func (h *Handler) DeleteConversation() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())
		convoID, err := uuid.Parse(chi.URLParam(r, "conversationID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid conversation ID")
			return
		}

		h.db.ExecContext(r.Context(),
			"UPDATE ai_conversations SET is_archived = true WHERE id = $1 AND workspace_id = $2 AND user_id = $3",
			convoID, wsID, userID,
		)
		JSON(w, http.StatusOK, map[string]string{"message": "conversation deleted"})
	}
}

func (h *Handler) SendAIMessage() http.HandlerFunc {
	type request struct {
		Content string `json:"content"`
		Model   string `json:"model"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())
		convoID, err := uuid.Parse(chi.URLParam(r, "conversationID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid conversation ID")
			return
		}

		var req request
		if err := decode(r, &req); err != nil || req.Content == "" {
			Error(w, http.StatusBadRequest, "content is required")
			return
		}

		selectedModel := req.Model
		useClaudeCode := selectedModel == "claude-code" && h.claude != nil && h.claude.IsAvailable()
		if selectedModel == "" {
			if h.claude != nil && h.claude.IsAvailable() {
				selectedModel = "claude-code"
				useClaudeCode = true
			} else {
				selectedModel = h.config.OllamaDefaultModel
			}
		}

		var exists bool
		h.db.GetContext(r.Context(), &exists,
			"SELECT EXISTS(SELECT 1 FROM ai_conversations WHERE id = $1 AND workspace_id = $2 AND user_id = $3)",
			convoID, wsID, userID,
		)
		if !exists {
			Error(w, http.StatusNotFound, "conversation not found")
			return
		}

		var userMsg model.AIMessage
		err = h.db.GetContext(r.Context(), &userMsg,
			`INSERT INTO ai_messages (conversation_id, role, content, context_page_ids)
			 VALUES ($1, $2, $3, $4) RETURNING *`,
			convoID, model.AIRoleUser, req.Content, model.UUIDArray{},
		)
		if err != nil {
			h.logger.Error("insert user message", "error", err)
			Error(w, http.StatusInternalServerError, "failed to save message")
			return
		}

		var history []model.AIMessage
		h.db.SelectContext(r.Context(), &history,
			`SELECT * FROM ai_messages WHERE conversation_id = $1 ORDER BY created_at`,
			convoID,
		)

		var reply string
		var latencyMs int

		if useClaudeCode {
			var userName string
			h.db.GetContext(r.Context(), &userName,
				"SELECT display_name FROM users WHERE id = $1", userID)
			if userName == "" {
				userName = "User"
			}

			ccMessages := make([]claudecode.Message, 0, len(history))
			for _, m := range history {
				ccMessages = append(ccMessages, claudecode.Message{
					Role:    m.Role,
					Content: m.Content,
				})
			}

			reply, latencyMs, err = h.claude.Chat(r.Context(), ccMessages, wsID.String(), userName)
			if err != nil {
				h.logger.Error("claude code chat failed", "error", err)
				reply = fmt.Sprintf("Claude Code encountered an error: %s", err.Error())
			}
		} else {
			workspaceContext := h.gatherWorkspaceContext(r.Context(), wsID)
			fileContext := h.getConversationFiles(r.Context(), convoID)

			systemPrompt := `You are Nexus AI, a workspace-aware personal assistant embedded in the NexusOS platform. You have full context of everything happening in this workspace — tasks, pages, meetings, decisions, workflows, knowledge graph, and whiteboards. Use this context to give informed, specific answers. Be concise and helpful. Reference specific items by name when relevant.`
			if workspaceContext != "" {
				systemPrompt += "\n\nHere is the current state of the workspace:\n\n" + workspaceContext
			}
			if fileContext != "" {
				systemPrompt += "\n\n" + fileContext
			}

			ollamaMessages := make([]ollama.Message, 0, len(history)+1)
			ollamaMessages = append(ollamaMessages, ollama.Message{
				Role:    "system",
				Content: systemPrompt,
			})
			for _, m := range history {
				ollamaMessages = append(ollamaMessages, ollama.Message{
					Role:    m.Role,
					Content: m.Content,
				})
			}

			start := time.Now()
			reply, err = h.ollama.Chat(r.Context(), selectedModel, ollamaMessages)
			latencyMs = int(time.Since(start).Milliseconds())

			if err != nil {
				h.logger.Error("ollama chat failed", "error", err, "model", selectedModel)
				reply = fmt.Sprintf("I couldn't reach the AI model (%s). Please ensure Ollama is running. Error: %s", selectedModel, err.Error())
			}
		}

		var assistantMsg model.AIMessage
		err = h.db.GetContext(r.Context(), &assistantMsg,
			`INSERT INTO ai_messages (conversation_id, role, content, model_used, latency_ms)
			 VALUES ($1, $2, $3, $4, $5) RETURNING *`,
			convoID, model.AIRoleAssistant, reply, selectedModel, latencyMs,
		)
		if err != nil {
			h.logger.Error("insert assistant message", "error", err)
			Error(w, http.StatusInternalServerError, "failed to save response")
			return
		}

		h.db.ExecContext(r.Context(),
			"UPDATE ai_conversations SET updated_at = now() WHERE id = $1", convoID,
		)

		JSON(w, http.StatusCreated, map[string]interface{}{
			"user_message":      userMsg,
			"assistant_message": assistantMsg,
		})
	}
}

func (h *Handler) ListAIModels() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var models []string
		defaultModel := h.config.OllamaDefaultModel

		if h.claude != nil && h.claude.IsAvailable() {
			models = append(models, "claude-code")
			defaultModel = "claude-code"
		}

		ollamaModels, err := h.ollama.ListModels(r.Context())
		if err != nil {
			h.logger.Error("list ollama models", "error", err)
			if len(models) == 0 {
				models = []string{h.config.OllamaDefaultModel}
			}
		} else {
			models = append(models, ollamaModels...)
		}

		JSON(w, http.StatusOK, map[string]interface{}{
			"models":        models,
			"default_model": defaultModel,
		})
	}
}

func (h *Handler) ListAIMessages() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())
		convoID, err := uuid.Parse(chi.URLParam(r, "conversationID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid conversation ID")
			return
		}

		var exists bool
		h.db.GetContext(r.Context(), &exists,
			"SELECT EXISTS(SELECT 1 FROM ai_conversations WHERE id = $1 AND workspace_id = $2 AND user_id = $3)",
			convoID, wsID, userID,
		)
		if !exists {
			Error(w, http.StatusNotFound, "conversation not found")
			return
		}

		var messages []model.AIMessage
		err = h.db.SelectContext(r.Context(), &messages,
			"SELECT * FROM ai_messages WHERE conversation_id = $1 ORDER BY created_at",
			convoID,
		)
		if err != nil {
			Error(w, http.StatusInternalServerError, "failed to list messages")
			return
		}
		if messages == nil {
			messages = []model.AIMessage{}
		}
		JSON(w, http.StatusOK, messages)
	}
}

func (h *Handler) SummarizePage() http.HandlerFunc {
	type request struct {
		PageID uuid.UUID `json:"page_id"`
		Model  string    `json:"model"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())

		var req request
		if err := decode(r, &req); err != nil {
			Error(w, http.StatusBadRequest, "page_id is required")
			return
		}

		var contentText *string
		err := h.db.GetContext(r.Context(), &contentText,
			"SELECT content_text FROM pages WHERE id = $1 AND workspace_id = $2 AND is_deleted = false",
			req.PageID, wsID,
		)
		if err != nil {
			Error(w, http.StatusNotFound, "page not found")
			return
		}

		if contentText == nil || strings.TrimSpace(*contentText) == "" {
			JSON(w, http.StatusOK, map[string]string{"summary": "This page has no content to summarize."})
			return
		}

		selectedModel := req.Model
		if selectedModel == "" {
			if h.claude != nil && h.claude.IsAvailable() {
				selectedModel = "claude-code"
			} else {
				selectedModel = h.config.OllamaFastModel
			}
		}

		var summary string
		if selectedModel == "claude-code" && h.claude != nil && h.claude.IsAvailable() {
			ccMsg := []claudecode.Message{
				{Role: "user", Content: "Provide a clear 2-4 sentence summary of the following content:\n\n" + *contentText},
			}
			summary, _, err = h.claude.Chat(r.Context(), ccMsg, wsID.String(), "System")
			if err != nil {
				h.logger.Error("summarize page via claude code", "error", err)
				if len(*contentText) > 200 {
					summary = (*contentText)[:200] + "..."
				} else {
					summary = *contentText
				}
			}
		} else {
			messages := []ollama.Message{
				{Role: "system", Content: "You are a concise summarizer. Provide a clear 2-4 sentence summary of the following content."},
				{Role: "user", Content: *contentText},
			}
			summary, err = h.ollama.Chat(r.Context(), selectedModel, messages)
			if err != nil {
				h.logger.Error("summarize page via ollama", "error", err)
				if len(*contentText) > 200 {
					summary = (*contentText)[:200] + "..."
				} else {
					summary = *contentText
				}
			}
		}

		JSON(w, http.StatusOK, map[string]string{"summary": summary})
	}
}

func (h *Handler) ExtractTasks() http.HandlerFunc {
	type request struct {
		PageID uuid.UUID `json:"page_id"`
		Model  string    `json:"model"`
	}
	type extractedTask struct {
		Title       string `json:"title"`
		Description string `json:"description"`
		Priority    string `json:"priority"`
	}
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())

		var req request
		if err := decode(r, &req); err != nil {
			Error(w, http.StatusBadRequest, "page_id is required")
			return
		}

		var contentText *string
		err := h.db.GetContext(r.Context(), &contentText,
			"SELECT content_text FROM pages WHERE id = $1 AND workspace_id = $2 AND is_deleted = false",
			req.PageID, wsID,
		)
		if err != nil {
			Error(w, http.StatusNotFound, "page not found")
			return
		}

		if contentText == nil || strings.TrimSpace(*contentText) == "" {
			JSON(w, http.StatusOK, map[string]interface{}{
				"tasks":   []extractedTask{},
				"message": "No content to extract tasks from.",
			})
			return
		}

		selectedModel := req.Model
		if selectedModel == "" {
			if h.claude != nil && h.claude.IsAvailable() {
				selectedModel = "claude-code"
			} else {
				selectedModel = h.config.OllamaFastModel
			}
		}

		extractPrompt := `Extract actionable tasks from the following text. Return ONLY a JSON array of objects with keys: "title" (short task name), "description" (one sentence), "priority" ("high", "medium", or "low"). If there are no actionable tasks, return an empty array [].`

		var reply string
		if selectedModel == "claude-code" && h.claude != nil && h.claude.IsAvailable() {
			ccMsg := []claudecode.Message{
				{Role: "user", Content: extractPrompt + "\n\n" + *contentText},
			}
			reply, _, err = h.claude.Chat(r.Context(), ccMsg, wsID.String(), "System")
			if err != nil {
				h.logger.Error("extract tasks via claude code", "error", err)
				JSON(w, http.StatusOK, map[string]interface{}{
					"tasks":   []extractedTask{},
					"message": "Failed to connect to Claude Code for task extraction.",
				})
				return
			}
		} else {
			messages := []ollama.Message{
				{Role: "system", Content: extractPrompt},
				{Role: "user", Content: *contentText},
			}
			reply, err = h.ollama.Chat(r.Context(), selectedModel, messages)
			if err != nil {
				h.logger.Error("extract tasks via ollama", "error", err)
				JSON(w, http.StatusOK, map[string]interface{}{
					"tasks":   []extractedTask{},
					"message": "Failed to connect to AI model for task extraction.",
				})
				return
			}
		}

		reply = strings.TrimSpace(reply)
		if idx := strings.Index(reply, "["); idx >= 0 {
			reply = reply[idx:]
		}
		if idx := strings.LastIndex(reply, "]"); idx >= 0 {
			reply = reply[:idx+1]
		}

		var tasks []extractedTask
		if err := json.Unmarshal([]byte(reply), &tasks); err != nil {
			JSON(w, http.StatusOK, map[string]interface{}{
				"tasks":   []extractedTask{},
				"raw":     reply,
				"message": "AI returned tasks in an unexpected format.",
			})
			return
		}

		JSON(w, http.StatusOK, map[string]interface{}{
			"tasks":   tasks,
			"message": fmt.Sprintf("Extracted %d tasks.", len(tasks)),
		})
	}
}

func (h *Handler) UploadConversationFile() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())
		convoID, err := uuid.Parse(chi.URLParam(r, "conversationID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid conversation ID")
			return
		}

		var exists bool
		h.db.GetContext(r.Context(), &exists,
			"SELECT EXISTS(SELECT 1 FROM ai_conversations WHERE id = $1 AND workspace_id = $2 AND user_id = $3)",
			convoID, wsID, userID,
		)
		if !exists {
			Error(w, http.StatusNotFound, "conversation not found")
			return
		}

		const maxFileBytes = 10 << 20
		r.Body = http.MaxBytesReader(w, r.Body, maxFileBytes)
		if err := r.ParseMultipartForm(maxFileBytes); err != nil {
			Error(w, http.StatusBadRequest, "file too large or invalid form data")
			return
		}
		file, header, err := r.FormFile("file")
		if err != nil {
			Error(w, http.StatusBadRequest, "file is required")
			return
		}
		defer file.Close()

		content, err := io.ReadAll(file)
		if err != nil {
			Error(w, http.StatusInternalServerError, "failed to read file")
			return
		}

		contentText := strings.ReplaceAll(string(content), "\x00", "")

		safeName := filepath.Base(header.Filename)
		if safeName == "" || safeName == "." || safeName == "/" {
			safeName = "upload"
		}

		var storageKey string
		if h.minio != nil {
			storageKey = fmt.Sprintf("workspaces/%s/ai-files/%s/%s-%s", wsID, convoID, uuid.New().String(), safeName)
			h.ensureBucket(r.Context(), h.config.MinioBucketName)
			file.Seek(0, 0)
			_, err = h.minio.PutObject(r.Context(), h.config.MinioBucketName, storageKey,
				file, header.Size, minio.PutObjectOptions{ContentType: header.Header.Get("Content-Type")})
			if err != nil {
				h.logger.Error("store ai file in minio", "error", err)
			}
		}

		type fileResult struct {
			ID             uuid.UUID `db:"id" json:"id"`
			ConversationID uuid.UUID `db:"conversation_id" json:"conversation_id"`
			FileName       string    `db:"file_name" json:"file_name"`
			FileSize       int64     `db:"file_size" json:"file_size"`
			ContentText    string    `db:"content_text" json:"content_text"`
			StorageKey     string    `db:"storage_key" json:"storage_key"`
			CreatedAt      time.Time `db:"created_at" json:"created_at"`
		}
		var result fileResult
		err = h.db.GetContext(r.Context(), &result,
			`INSERT INTO ai_conversation_files (conversation_id, file_name, file_size, content_text, storage_key)
			 VALUES ($1, $2, $3, $4, $5) RETURNING *`,
			convoID, safeName, header.Size, contentText, storageKey,
		)
		if err != nil {
			h.logger.Error("insert ai file record", "error", err)
			Error(w, http.StatusInternalServerError, "failed to save file")
			return
		}

		JSON(w, http.StatusCreated, result)
	}
}

func (h *Handler) ListConversationFiles() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		wsID := middleware.GetWorkspaceID(r.Context())
		userID := middleware.GetUserID(r.Context())
		convoID, err := uuid.Parse(chi.URLParam(r, "conversationID"))
		if err != nil {
			Error(w, http.StatusBadRequest, "invalid conversation ID")
			return
		}

		var exists bool
		h.db.GetContext(r.Context(), &exists,
			"SELECT EXISTS(SELECT 1 FROM ai_conversations WHERE id = $1 AND workspace_id = $2 AND user_id = $3)",
			convoID, wsID, userID,
		)
		if !exists {
			Error(w, http.StatusNotFound, "conversation not found")
			return
		}

		type fileRow struct {
			ID          uuid.UUID `db:"id" json:"id"`
			FileName    string    `db:"file_name" json:"file_name"`
			FileSize    int64     `db:"file_size" json:"file_size"`
			CreatedAt   time.Time `db:"created_at" json:"created_at"`
		}
		var files []fileRow
		err = h.db.SelectContext(r.Context(), &files,
			`SELECT id, file_name, file_size, created_at FROM ai_conversation_files
			 WHERE conversation_id = $1 ORDER BY created_at`, convoID)
		if err != nil {
			Error(w, http.StatusInternalServerError, "failed to list files")
			return
		}
		if files == nil {
			files = []fileRow{}
		}
		JSON(w, http.StatusOK, files)
	}
}
