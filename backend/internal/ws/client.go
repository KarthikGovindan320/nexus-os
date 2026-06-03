package ws

import (
	"encoding/json"
	"log/slog"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/gorilla/websocket"
)

const (
	writeWait      = 10 * time.Second
	pongWait       = 60 * time.Second
	pingPeriod     = (pongWait * 9) / 10
	maxMessageSize = 1 << 20 // 1 MB
)

type Client struct {
	hub       *Hub
	conn      *websocket.Conn
	send      chan *RoomMessage
	userID    uuid.UUID
	rooms     []string
	closed    bool
	logger    *slog.Logger
	closeOnce sync.Once
}

func (c *Client) closeSend() {
	c.closeOnce.Do(func() {
		close(c.send)
	})
}

type WSMessage struct {
	Type    string          `json:"type"`
	Room    string          `json:"room,omitempty"`
	Payload json.RawMessage `json:"payload,omitempty"`
}

func NewClient(hub *Hub, conn *websocket.Conn, userID uuid.UUID, logger *slog.Logger) *Client {
	return &Client{
		hub:    hub,
		conn:   conn,
		send:   make(chan *RoomMessage, 256),
		userID: userID,
		logger: logger,
	}
}

func (c *Client) UserID() uuid.UUID { return c.userID }

func (c *Client) ReadPump() {
	defer func() {
		c.hub.Unregister(c)
		c.conn.Close()
	}()

	c.conn.SetReadLimit(maxMessageSize)
	c.conn.SetReadDeadline(time.Now().Add(pongWait))
	c.conn.SetPongHandler(func(string) error {
		c.conn.SetReadDeadline(time.Now().Add(pongWait))
		return nil
	})

	for {
		msgType, data, err := c.conn.ReadMessage()
		if err != nil {
			if websocket.IsUnexpectedCloseError(err, websocket.CloseGoingAway, websocket.CloseNormalClosure) {
				c.logger.Error("websocket read error", "error", err, "user_id", c.userID)
			}
			break
		}

		var msg WSMessage
		if err := json.Unmarshal(data, &msg); err != nil {
			c.logger.Warn("invalid ws message", "error", err, "user_id", c.userID)
			continue
		}

		switch msg.Type {
		case "join_page", "join_room":
			if !c.hub.JoinRoom(c, msg.Room) {
				c.logger.Warn("ws room join denied", "user_id", c.userID, "room", msg.Room)
			}
		case "leave_page", "leave_room":
			c.hub.LeaveRoom(c, msg.Room)
		case "ping":
			resp, _ := json.Marshal(WSMessage{Type: "pong"})
			c.hub.Send(c, &RoomMessage{
				Data:    resp,
				MsgType: websocket.TextMessage,
			})
		default:
			if msg.Room != "" {
				if !c.hub.IsInRoom(c, msg.Room) {
					c.logger.Warn("ws broadcast denied: not in room", "user_id", c.userID, "room", msg.Room)
					continue
				}
				c.hub.Broadcast(&RoomMessage{
					Room:    msg.Room,
					Data:    data,
					Sender:  c,
					MsgType: msgType,
				})
			}
		}
	}
}

func (c *Client) WritePump() {
	ticker := time.NewTicker(pingPeriod)
	defer func() {
		ticker.Stop()
		c.conn.Close()
	}()

	for {
		select {
		case msg, ok := <-c.send:
			c.conn.SetWriteDeadline(time.Now().Add(writeWait))
			if !ok {
				c.conn.WriteMessage(websocket.CloseMessage, []byte{})
				return
			}
			if err := c.conn.WriteMessage(msg.MsgType, msg.Data); err != nil {
				return
			}

		case <-ticker.C:
			c.conn.SetWriteDeadline(time.Now().Add(writeWait))
			if err := c.conn.WriteMessage(websocket.PingMessage, nil); err != nil {
				return
			}
		}
	}
}
