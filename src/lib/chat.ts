import { API, api, ApiError } from "./api";
import type { ChatMessage } from "./types";

export type ChatHandlers = {
  onMessage: (m: ChatMessage) => void;
  onOnline: (online: boolean) => void;
  /** `cid` names the message that was refused, when it was about one. */
  onError: (code: string, cid?: string | null) => void;
  onClosed: (e: unknown) => void;
};
export type Outgoing = { cid: string } & ({ type: "text"; text: string } | { type: "voice"; note_id: string; duration_ms: number });
export interface Chat {
  /** False when there is no connection. Otherwise it is on its way: it has arrived when it comes back with its `cid`. */
  send(m: Outgoing): boolean;
  close(): void;
}

/** Chat over a WebSocket, independent of the video call. Each connection needs a fresh single-use ticket. After a drop it
 *  reconnects with growing pauses; the server then replays the history, so callers must ignore ids they already have. */
export function openChat(id: string, h: ChatHandlers): Chat {
  let ws: WebSocket | null = null;
  let closed = false;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const later = () => {
    if (!closed) timer = setTimeout(() => void connect(), Math.min(1000 * 2 ** failures++, 15_000));
  };
  /** When the server says this room is closed to us, stop asking. */
  function giveUpOrRetry(e: unknown): void {
    if (e instanceof ApiError && [401, 403, 404, 409, 425].includes(e.status)) {
      if (!closed) h.onClosed(e);
      closed = true;
    } else later();
  }
  async function connect(): Promise<void> {
    try {
      const { ticket } = await api<{ ticket: string }>(`/sessions/${id}/ws-ticket`, { method: "POST" });
      if (closed) return;
      const socket = new WebSocket(`${API.replace(/^http/, "ws")}/ws/sessions/${id}`);
      ws = socket;
      let admitted = false;
      const admit = () => {
        if (!admitted) h.onOnline(true);
        admitted = true;
        failures = 0;
      };
      // The ticket travels as the first message, because addresses end up in logs.
      socket.onopen = () => {
        socket.send(JSON.stringify({ ticket }));
        setTimeout(() => void (socket.readyState === WebSocket.OPEN && admit()), 400);
      };
      socket.onmessage = (e) => {
        admit();
        const m = JSON.parse(e.data as string) as ChatMessage & { error?: string };
        if (m.error) h.onError(m.error, m.cid);
        else h.onMessage(m);
      };
      socket.onclose = (e) => {
        h.onOnline(false);
        if (e.code === 4429) {
          closed = true;
          return h.onClosed(new ApiError(429, "open in too many tabs"));
        }
        // 4403: the session ended or this login may no longer be here. The next ticket request says which.
        if (e.code !== 4403) return later();
        void api(`/sessions/${id}/ws-ticket`, { method: "POST" }).then(later, giveUpOrRetry);
      };
    } catch (e) {
      giveUpOrRetry(e);
    }
  }
  if (import.meta.env.MODE === "demo") {
    let inner: Chat | null = null;
    void import("../demo/realtime").then((d) => {
      if (!closed) inner = d.demoChat(id, h);
    });
    return {
      send: (m) => inner?.send(m) ?? false,
      close: () => {
        closed = true;
        inner?.close();
      },
    };
  }
  void connect();
  return {
    send(m) {
      if (ws?.readyState !== WebSocket.OPEN) return false;
      ws.send(JSON.stringify(m));
      return true;
    },
    close() {
      closed = true;
      clearTimeout(timer);
      if (ws) {
        ws.onclose = null;
        ws.close();
      }
    },
  };
}
