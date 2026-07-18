import { isMockMode } from "@/lib/mock";

type MessageHandler = (data: WSMessage) => void;

interface WSMessage {
  type: string;
  room?: string;
  payload?: unknown;
  user_id?: string;
  timestamp?: string;
}

class WSClient {
  private socket: WebSocket | null = null;
  private url: string;
  private handlers = new Map<string, Set<MessageHandler>>();
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 10;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private rooms = new Set<string>();
  private intentionallyClosed = false;

  constructor() {
    const wsUrl = process.env.NEXT_PUBLIC_WS_URL || "ws://localhost:8000";
    this.url = `${wsUrl}/api/v1/ws`;
  }

  connect(token: string): void {
    if (isMockMode || typeof WebSocket === "undefined") {
      this.emit("connected", { type: "connected" });
      return;
    }
    if (
      this.socket?.readyState === WebSocket.OPEN ||
      this.socket?.readyState === WebSocket.CONNECTING
    ) {
      return;
    }

    this.intentionallyClosed = false;
    this.socket = new WebSocket(`${this.url}?token=${encodeURIComponent(token)}`);

    this.socket.onopen = () => {
      this.reconnectAttempts = 0;
      this.startPing();
      this.rooms.forEach((room) => this.joinRoom(room));
      this.emit("connected", { type: "connected" });
    };

    this.socket.onmessage = (event) => {
      try {
        const msg: WSMessage = JSON.parse(event.data);
        this.emit(msg.type, msg);
      } catch {
        // ignore malformed messages
      }
    };

    this.socket.onclose = () => {
      this.stopPing();
      this.emit("disconnected", { type: "disconnected" });
      if (!this.intentionallyClosed) {
        this.scheduleReconnect();
      }
    };

    this.socket.onerror = () => {
      this.socket?.close();
    };
  }

  disconnect(): void {
    this.intentionallyClosed = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.stopPing();
    if (this.socket) {
      this.socket.onclose = null;
      this.socket.onerror = null;
      this.socket.close();
      this.socket = null;
    }
    this.rooms.clear();
  }

  send(msg: WSMessage): void {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(msg));
    }
  }

  joinRoom(room: string): void {
    this.rooms.add(room);
    this.send({ type: "join_room", room });
  }

  leaveRoom(room: string): void {
    this.rooms.delete(room);
    this.send({ type: "leave_room", room });
  }

  on(type: string, handler: MessageHandler): () => void {
    if (!this.handlers.has(type)) {
      this.handlers.set(type, new Set());
    }
    this.handlers.get(type)!.add(handler);
    return () => this.handlers.get(type)?.delete(handler);
  }

  private emit(type: string, data: WSMessage): void {
    this.handlers.get(type)?.forEach((h) => h(data));
    this.handlers.get("*")?.forEach((h) => h(data));
  }

  private startPing(): void {
    this.pingTimer = setInterval(() => {
      this.send({ type: "ping" });
    }, 30_000);
  }

  private stopPing(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private scheduleReconnect(): void {
    if (this.intentionallyClosed || this.reconnectAttempts >= this.maxReconnectAttempts) return;
    const delay = Math.min(1000 * 2 ** this.reconnectAttempts, 30_000);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.intentionallyClosed) return;
      const freshToken =
        typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      if (!freshToken) return;
      this.reconnectAttempts++;
      this.connect(freshToken);
    }, delay);
  }
}

export const wsClient = new WSClient();
