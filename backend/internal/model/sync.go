package model

import (
	"time"

	"github.com/google/uuid"
)

type OperationLog struct {
	ID             uuid.UUID       `db:"id" json:"id"`
	WorkspaceID    uuid.UUID       `db:"workspace_id" json:"workspace_id"`
	ClientNodeID   string          `db:"client_node_id" json:"client_node_id"`
	OperationType  string          `db:"operation_type" json:"operation_type"`
	EntityID       uuid.UUID       `db:"entity_id" json:"entity_id"`
	VectorClock    NullableJSON `db:"vector_clock" json:"vector_clock"`
	Payload        NullableJSON `db:"payload" json:"payload"`
	CreatedAt      time.Time       `db:"created_at" json:"created_at"`
	ReceivedAt     time.Time       `db:"received_at" json:"received_at"`
	SequenceNumber int64           `db:"sequence_number" json:"sequence_number"`
}
