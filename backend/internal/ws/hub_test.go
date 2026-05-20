package ws

import (
	"io"
	"log/slog"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/gorilla/websocket"
)

func testLogger() *slog.Logger {
	return slog.New(slog.NewTextHandler(io.Discard, nil))
}

func TestHubScopedBroadcastAndLifecycle(t *testing.T) {
	logger := testLogger()
	hub := NewHub(logger)
	go hub.Run()

	wsA := WorkspaceRoom(uuid.New())
	wsB := WorkspaceRoom(uuid.New())

	c1 := NewClient(hub, nil, uuid.New(), logger)
	c2 := NewClient(hub, nil, uuid.New(), logger)
	c3 := NewClient(hub, nil, uuid.New(), logger)

	hub.JoinRoom(c1, wsA)
	hub.JoinRoom(c1, wsA) // duplicate join should be idempotent
	hub.JoinRoom(c2, wsA)
	hub.JoinRoom(c3, wsB)

	if len(hub.RoomClients(wsA)) != 2 {
		t.Fatalf("expected 2 clients in wsA, got %d", len(hub.RoomClients(wsA)))
	}
	if len(c1.rooms) != 1 {
		t.Fatalf("expected deduplicated client rooms slice length 1, got %d", len(c1.rooms))
	}

	payload := []byte(`{"type":"page_updated"}`)
	hub.Broadcast(&RoomMessage{
		Room:    wsA,
		Data:    payload,
		Sender:  c1,
		MsgType: websocket.TextMessage,
	})

	// c2 in wsA should receive the broadcast.
	select {
	case msg := <-c2.send:
		if string(msg.Data) != string(payload) {
			t.Fatalf("expected payload %q, got %q", payload, msg.Data)
		}
	case <-time.After(500 * time.Millisecond):
		t.Fatal("timed out waiting for broadcast to c2")
	}

	// Sender c1 must not receive its own broadcast.
	select {
	case msg := <-c1.send:
		t.Fatalf("sender should not receive own broadcast, got %q", msg.Data)
	case <-time.After(50 * time.Millisecond):
	}

	// c3 in wsB must not receive wsA's broadcast.
	select {
	case msg := <-c3.send:
		t.Fatalf("client in other workspace should not receive broadcast, got %q", msg.Data)
	case <-time.After(50 * time.Millisecond):
	}

	// Leaving a room removes the client cleanly.
	hub.LeaveRoom(c2, wsA)
	if len(hub.RoomClients(wsA)) != 1 {
		t.Fatalf("expected 1 client left in wsA, got %d", len(hub.RoomClients(wsA)))
	}

	// Double unregister must never panic.
	hub.Unregister(c1)
	hub.Unregister(c1)

	select {
	case _, ok := <-c1.send:
		if ok {
			t.Fatal("expected c1.send channel to be closed after unregister")
		}
	case <-time.After(500 * time.Millisecond):
		t.Fatal("timed out waiting for c1.send to close")
	}
}

func TestRoomNamingHelpers(t *testing.T) {
	id := uuid.New()
	if got := WorkspaceRoom(id); got != "workspace:"+id.String() {
		t.Fatalf("unexpected WorkspaceRoom: %q", got)
	}
	if got := PageRoom(id); got != "page:"+id.String() {
		t.Fatalf("unexpected PageRoom: %q", got)
	}
}
