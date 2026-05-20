package handler

import (
	"net/http"
	"strings"

	"github.com/gorilla/websocket"
	"github.com/nexusos/backend/internal/middleware"
	"github.com/nexusos/backend/internal/ws"
)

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

		wsID := r.URL.Query().Get("workspace_id")
		if wsID != "" {
			h.hub.JoinRoom(client, "workspace:"+strings.TrimSpace(wsID))
		}

		h.hub.Register(client)

		go client.WritePump()
		go client.ReadPump()
	}
}
