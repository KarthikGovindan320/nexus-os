package ws

import (
	"log/slog"
	"sync"

	"github.com/google/uuid"
)

type Hub struct {
	rooms      map[string]map[*Client]bool
	register   chan *Client
	unregister chan *Client
	broadcast  chan *RoomMessage
	mu         sync.RWMutex
	logger     *slog.Logger
}

type RoomMessage struct {
	Room    string
	Data    []byte
	Sender  *Client
	MsgType int
}

func NewHub(logger *slog.Logger) *Hub {
	return &Hub{
		rooms:      make(map[string]map[*Client]bool),
		register:   make(chan *Client, 256),
		unregister: make(chan *Client, 256),
		broadcast:  make(chan *RoomMessage, 256),
		logger:     logger,
	}
}

func (h *Hub) Run() {
	for {
		select {
		case client := <-h.register:
			h.mu.Lock()
			for _, room := range client.rooms {
				if h.rooms[room] == nil {
					h.rooms[room] = make(map[*Client]bool)
				}
				h.rooms[room][client] = true
			}
			h.mu.Unlock()
			h.logger.Debug("client registered", "user_id", client.userID, "rooms", client.rooms)

		case client := <-h.unregister:
			h.mu.Lock()
			for _, room := range client.rooms {
				if clients, ok := h.rooms[room]; ok {
					delete(clients, client)
					if len(clients) == 0 {
						delete(h.rooms, room)
					}
				}
			}
			h.mu.Unlock()
			client.closeSend()
			h.logger.Debug("client unregistered", "user_id", client.userID)

		case msg := <-h.broadcast:
			h.mu.RLock()
			clients := h.rooms[msg.Room]
			for client := range clients {
				if client == msg.Sender {
					continue
				}
				select {
				case client.send <- msg:
				default:
					go func(c *Client) { h.unregister <- c }(client)
				}
			}
			h.mu.RUnlock()
		}
	}
}

func (h *Hub) Register(client *Client)   { h.register <- client }
func (h *Hub) Unregister(client *Client)  { h.unregister <- client }
func (h *Hub) Broadcast(msg *RoomMessage) { h.broadcast <- msg }

func (h *Hub) JoinRoom(client *Client, room string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.rooms[room] == nil {
		h.rooms[room] = make(map[*Client]bool)
	}
	h.rooms[room][client] = true
	for _, r := range client.rooms {
		if r == room {
			return
		}
	}
	client.rooms = append(client.rooms, room)
}

func (h *Hub) LeaveRoom(client *Client, room string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if clients, ok := h.rooms[room]; ok {
		delete(clients, client)
		if len(clients) == 0 {
			delete(h.rooms, room)
		}
	}
	for i, r := range client.rooms {
		if r == room {
			client.rooms = append(client.rooms[:i], client.rooms[i+1:]...)
			break
		}
	}
}

func (h *Hub) RoomClients(room string) []uuid.UUID {
	h.mu.RLock()
	defer h.mu.RUnlock()
	var ids []uuid.UUID
	for client := range h.rooms[room] {
		ids = append(ids, client.userID)
	}
	return ids
}

func WorkspaceRoom(workspaceID uuid.UUID) string {
	return "workspace:" + workspaceID.String()
}

func PageRoom(pageID uuid.UUID) string {
	return "page:" + pageID.String()
}
