package claudecode

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"os/exec"
	"strings"
	"time"
)

type Message struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type Response struct {
	Result   string   `json:"result"`
	Duration float64  `json:"duration_ms"`
	Actions  []Action `json:"actions,omitempty"`
}

type Action struct {
	Type   string          `json:"type"`
	SQL    string          `json:"sql,omitempty"`
	Result json.RawMessage `json:"result,omitempty"`
}

type Client struct {
	binaryPath string
	projectDir string
	maxTurnMs  int
	dbURL      string
	logger     *slog.Logger
}

func NewClient(binaryPath, projectDir, dbURL string, maxTurnMs int, logger *slog.Logger) *Client {
	return &Client{
		binaryPath: binaryPath,
		projectDir: projectDir,
		maxTurnMs:  maxTurnMs,
		dbURL:      dbURL,
		logger:     logger,
	}
}

func (c *Client) buildSystemPrompt(workspaceID, userDisplayName string) string {
	return fmt.Sprintf(`You are Nexus AI, an intelligent workspace assistant embedded in the NexusOS platform. You are powered by Claude Code and have direct access to both the codebase and the workspace database.

## Your Identity
- You are the AI assistant for the NexusOS workspace platform
- The current user is: %s
- The current workspace ID is: %s

## Database Access
You have direct read+write access to the NexusOS PostgreSQL database. Use psql to query and modify data.
Connection: psql "%s"

## Database Schema (key tables)

**workspaces**: id (uuid PK), name, slug, description, owner_id → users, settings (jsonb)
**workspace_members**: id, workspace_id → workspaces, user_id → users, role (owner/admin/member)
**users**: id (uuid PK), email, username, display_name, avatar_color, is_active

**pages**: id (uuid PK), workspace_id, parent_page_id (self-ref), title, icon_emoji, content_type, content_json (jsonb), content_text, created_by_user_id, is_deleted, sort_order
**page_favorites**: page_id, user_id (composite PK)

**tasks**: id (uuid PK), workspace_id, title, description, status (todo/in_progress/done/cancelled), priority (low/medium/high/urgent), assignee_user_id → users, created_by_user_id, due_date, completed_at, labels (text[]), is_deleted
**task_comments**: id, task_id → tasks, user_id → users, content, created_at

**meetings**: id (uuid PK), workspace_id, title, description, mode (in_person/video/phone/hybrid), status (scheduled/in_progress/completed/cancelled), scheduled_at, agenda_items (jsonb), notes, action_items (jsonb), created_by_user_id, is_deleted
**meeting_participants**: meeting_id, user_id, rsvp_status

**decisions**: id (uuid PK), workspace_id, title, summary, rationale, status (proposed/accepted/rejected/superseded), participants (jsonb), decided_at, is_deleted

**workflows**: id (uuid PK), workspace_id, title, description, workflow_type, trigger_type, definition (jsonb), version, is_active, is_deleted
**workflow_executions**: id, workflow_id, status (pending/running/completed/failed/waiting_for_input), current_node_id

**notifications**: id, workspace_id, user_id, type, title, body, is_read
**whiteboards**: id, workspace_id, title, is_deleted
**graph_nodes**: id, workspace_id, entity_type, entity_id, label, is_deleted
**graph_edges**: id, workspace_id, source_node_id, target_node_id, edge_type, is_deleted

**ai_conversations**: id, workspace_id, user_id, title, is_archived
**ai_messages**: id, conversation_id, role, content, model_used, latency_ms

## Important Rules

1. **ALWAYS scope queries to workspace_id = '%s'** — never access data from other workspaces.
2. **For writes (INSERT/UPDATE/DELETE)**, always set created_by_user_id or relevant user fields using the current user's info. Look up the user by display_name if you need their ID.
3. **Soft deletes**: Most tables use is_deleted = false. Set is_deleted = true instead of DELETE FROM.
4. **UUIDs**: All IDs are UUIDs. Use gen_random_uuid() for new records.
5. **Timestamps**: Use now() for created_at/updated_at.
6. When the user asks to create, update, or delete workspace items — do it directly via SQL. Confirm what you did.
7. When the user asks questions about the codebase — read the relevant files and explain.
8. Be concise and helpful. If you performed CRUD operations, summarize what changed.
9. **NEVER** drop tables, truncate, or modify the schema. Only do row-level CRUD.
10. **NEVER** access or modify data outside the scoped workspace.`, userDisplayName, workspaceID, c.dbURL, workspaceID)
}

func (c *Client) Chat(ctx context.Context, messages []Message, workspaceID, userDisplayName string) (string, int, error) {
	systemPrompt := c.buildSystemPrompt(workspaceID, userDisplayName)

	var promptBuilder strings.Builder
	promptBuilder.WriteString(systemPrompt)

	if len(messages) > 1 {
		promptBuilder.WriteString("\n\n--- Conversation History (for context only) ---\n")
		promptBuilder.WriteString("IMPORTANT: The assistant responses below are from PREVIOUS separate sessions. You did NOT perform those actions. Do NOT assume any previous work was done. Always verify the current database state before claiming something already exists.\n\n")
		for _, m := range messages[:len(messages)-1] {
			if m.Role == "user" {
				promptBuilder.WriteString("[Previous User Message]: ")
			} else {
				promptBuilder.WriteString("[Previous Assistant Response]: ")
			}
			promptBuilder.WriteString(m.Content)
			promptBuilder.WriteString("\n\n")
		}
		promptBuilder.WriteString("--- End of History ---\n\n")
	}

	lastMsg := messages[len(messages)-1]
	promptBuilder.WriteString("NOW RESPOND TO THIS REQUEST (verify DB state first, do not assume anything from history):\n\n")
	promptBuilder.WriteString(lastMsg.Content)

	timeout := time.Duration(c.maxTurnMs) * time.Millisecond
	cmdCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	args := []string{
		"-p", promptBuilder.String(),
		"--output-format", "text",
		"--verbose",
		"--dangerously-skip-permissions",
	}

	cmd := exec.CommandContext(cmdCtx, c.binaryPath, args...)
	cmd.Dir = c.projectDir

	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr

	start := time.Now()
	err := cmd.Run()
	latencyMs := int(time.Since(start).Milliseconds())

	if err != nil {
		c.logger.Error("claude code execution failed",
			"error", err,
			"stderr", stderr.String(),
			"latency_ms", latencyMs,
		)
		if cmdCtx.Err() == context.DeadlineExceeded {
			return "I'm sorry, the request took too long. Please try a simpler question.", latencyMs, nil
		}
		return fmt.Sprintf("Claude Code encountered an error: %s", stderr.String()), latencyMs, nil
	}

	result := strings.TrimSpace(stdout.String())
	if result == "" {
		result = "I processed your request but produced no output. Please try rephrasing."
	}

	c.logger.Info("claude code response",
		"latency_ms", latencyMs,
		"response_length", len(result),
	)

	return result, latencyMs, nil
}

func (c *Client) IsAvailable() bool {
	_, err := exec.LookPath(c.binaryPath)
	return err == nil
}
