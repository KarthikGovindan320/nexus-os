package model

import (
	"time"

	"github.com/google/uuid"
)

type AIConversation struct {
	ID          uuid.UUID `db:"id" json:"id"`
	WorkspaceID uuid.UUID `db:"workspace_id" json:"workspace_id"`
	UserID      uuid.UUID `db:"user_id" json:"user_id"`
	Title       *string   `db:"title" json:"title"`
	CreatedAt   time.Time `db:"created_at" json:"created_at"`
	UpdatedAt   time.Time `db:"updated_at" json:"updated_at"`
	IsArchived  bool      `db:"is_archived" json:"is_archived"`
}

type AIMessage struct {
	ID             uuid.UUID `db:"id" json:"id"`
	ConversationID uuid.UUID `db:"conversation_id" json:"conversation_id"`
	Role           string    `db:"role" json:"role"`
	Content        string    `db:"content" json:"content"`
	ContextPageIDs UUIDArray `db:"context_page_ids" json:"context_page_ids"`
	ModelUsed      *string   `db:"model_used" json:"model_used"`
	CreatedAt      time.Time `db:"created_at" json:"created_at"`
	LatencyMs      *int      `db:"latency_ms" json:"latency_ms"`
	TokenCount     *int      `db:"token_count" json:"token_count"`
}

type WorkspaceEmbedding struct {
	ID               uuid.UUID `db:"id" json:"id"`
	WorkspaceID      uuid.UUID `db:"workspace_id" json:"workspace_id"`
	EntityType       string    `db:"entity_type" json:"entity_type"`
	EntityID         uuid.UUID `db:"entity_id" json:"entity_id"`
	ChunkIndex       int       `db:"chunk_index" json:"chunk_index"`
	ChromaDocumentID string    `db:"chroma_document_id" json:"chroma_document_id"`
	ContentHash      string    `db:"content_hash" json:"content_hash"`
	ModelUsed        string    `db:"model_used" json:"model_used"`
	CreatedAt        time.Time `db:"created_at" json:"created_at"`
}

const (
	AIRoleUser      = "user"
	AIRoleAssistant = "assistant"
	AIRoleSystem    = "system"
)
