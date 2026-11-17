export async function apiGet<T = any>(path: string): Promise<T> {
  const res = await fetch(path);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `Request failed: ${res.status}`);
  return data as T;
}

export async function apiPost<T = any>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : '{}',
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `Request failed: ${res.status}`);
  return data as T;
}

type EventHandler = (payload: any) => void;
const listeners = new Map<string, Set<EventHandler>>();
let socket: WebSocket | null = null;

export function connectRealtime() {
  if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
    return;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  socket = new WebSocket(`${proto}//${window.location.host}/ws`);
  socket.onmessage = (ev) => {
    try {
      const msg = JSON.parse(ev.data);
      const set = listeners.get(msg.event);
      if (set) {
        for (const fn of set) fn(msg.payload);
      }
    } catch {
      // ignore
    }
  };
  socket.onclose = () => {
    setTimeout(() => connectRealtime(), 3000);
  };
}

export function onRealtime(event: string, fn: EventHandler): () => void {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event)!.add(fn);
  return () => listeners.get(event)?.delete(fn);
}
