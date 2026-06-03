package handler

import (
	"context"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/gorilla/websocket"
	"github.com/nexusos/backend/internal/middleware"
	"github.com/nexusos/backend/internal/ws"
)

func (h *Handler) authorizeWSRoom(userID uuid.UUID, room string) bool {
	if h.db == nil || userID == uuid.Nil {
		return false
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	switch {
	case strings.HasPrefix(room, "workspace:"):
		wsUUID, err := uuid.Parse(strings.TrimPrefix(room, "workspace:"))
		if err != nil {
			return false
		}
		var exists bool
		if err := h.db.GetContext(ctx, &exists,
			`SELECT EXISTS(
				SELECT 1 FROM workspace_members wm
				JOIN workspaces w ON w.id = wm.workspace_id
				WHERE wm.workspace_id = $1 AND wm.user_id = $2 AND w.is_archived = false
			)`, wsUUID, userID,
		); err != nil {
			return false
		}
		return exists

	case strings.HasPrefix(room, "page:"):
		pageUUID, err := uuid.Parse(strings.TrimPrefix(room, "page:"))
		if err != nil {
			return false
		}
		var exists bool
		if err := h.db.GetContext(ctx, &exists,
			`SELECT EXISTS(
				SELECT 1 FROM pages p
				JOIN workspace_members wm ON wm.workspace_id = p.workspace_id
				JOIN workspaces w ON w.id = p.workspace_id
				WHERE p.id = $1 AND wm.user_id = $2 AND p.is_deleted = false AND w.is_archived = false
			)`, pageUUID, userID,
		); err != nil {
			return false
		}
		return exists

	default:
		return false
	}
}

func (h *Handler) checkWSOrigin(r *http.Request) bool {
	origin := r.Header.Get("Origin")
	if origin == "" {
		return true
	}
	if h.config == nil {
		return false
	}
	for _, allowed := range h.config.AllowedOrigins {
		if allowed == "*" || strings.EqualFold(strings.TrimSpace(allowed), origin) {
			return true
		}
	}
	return false
}

func (h *Handler) WebSocket() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		userID := middleware.GetUserID(r.Context())

		var initialRoom string
		if wsIDStr := strings.TrimSpace(r.URL.Query().Get("workspace_id")); wsIDStr != "" {
			wsUUID, err := uuid.Parse(wsIDStr)
			if err != nil {
				Error(w, http.StatusBadRequest, "invalid workspace_id")
				return
			}
			room := ws.WorkspaceRoom(wsUUID)
			if !h.authorizeWSRoom(userID, room) {
				Error(w, http.StatusForbidden, "not a member of this workspace")
				return
			}
			initialRoom = room
		}

		upgrader := websocket.Upgrader{
			ReadBufferSize:  1024,
			WriteBufferSize: 1024,
			CheckOrigin:     h.checkWSOrigin,
		}

		conn, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			h.logger.Error("websocket upgrade failed", "error", err)
			return
		}

		client := ws.NewClient(h.hub, conn, userID, h.logger)

		if initialRoom != "" {
			h.hub.JoinRoom(client, initialRoom)
		}

		h.hub.Register(client)

		go client.WritePump()
		go client.ReadPump()
	}
}
