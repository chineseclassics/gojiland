import type { ClientMessage, RoomSize, ServerMessage } from './shared/protocol';

function apiBase(): string {
  const base = import.meta.env.BASE_URL || '/';
  return base.endsWith('/') ? base.slice(0, -1) : base;
}

export async function createRoom(size: RoomSize): Promise<{ code: string; size: RoomSize }> {
  const res = await fetch(`${apiBase()}/api/room/create`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ size }),
  });
  const data = (await res.json()) as { ok: boolean; code?: string; size?: RoomSize; error?: string };
  if (!res.ok || !data.ok || !data.code || !data.size) {
    throw new Error(data.error || 'Could not create room');
  }
  return { code: data.code, size: data.size };
}

export async function roomInfo(
  code: string,
): Promise<{ ok: boolean; hasHost?: boolean; error?: string }> {
  const res = await fetch(`${apiBase()}/api/room/info?code=${encodeURIComponent(code)}`);
  if (!res.ok) {
    return { ok: false, error: `Lookup failed (${res.status})` };
  }
  return (await res.json()) as { ok: boolean; hasHost?: boolean; error?: string };
}

export type NetHandlers = {
  onMessage: (msg: ServerMessage) => void;
  onClose: () => void;
  onOpen: () => void;
};

export class RoomSocket {
  private ws: WebSocket | null = null;
  private handlers: NetHandlers;

  constructor(handlers: NetHandlers) {
    this.handlers = handlers;
  }

  connect(code: string) {
    this.close();
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const url = `${proto}://${location.host}${apiBase()}/api/room/ws?code=${encodeURIComponent(code)}`;
    const ws = new WebSocket(url);
    this.ws = ws;
    ws.addEventListener('open', () => this.handlers.onOpen());
    ws.addEventListener('message', (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as ServerMessage;
        this.handlers.onMessage(msg);
      } catch {
        /* ignore */
      }
    });
    ws.addEventListener('close', () => this.handlers.onClose());
    ws.addEventListener('error', () => this.handlers.onClose());
  }

  send(msg: ClientMessage) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  close() {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
