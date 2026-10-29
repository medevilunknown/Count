import { Client, type Room } from 'colyseus.js';
import type { Action, ChatMessage, ClientMsg, GameUpdate, JoinOptions, LobbyView } from '@count/engine';
import { Store, type GameConn } from './store';
import { serverHttp, serverWs } from './identity';

const RESUME_KEY = 'count.resume';

export type OnlineIntent =
  | { kind: 'create'; options: JoinOptions }
  | { kind: 'join'; code: string; options: JoinOptions }
  | { kind: 'quick'; options: JoinOptions }
  | { kind: 'resume'; token: string };

/** Real-time play through the authoritative Colyseus server. */
export class OnlineConn implements GameConn {
  private store = new Store('online');
  private client = new Client(serverWs());
  private room: Room | null = null;
  private left = false;
  private ids = 0;

  constructor(intent: OnlineIntent) { void this.connect(intent); }
  get = this.store.get;
  subscribe = this.store.subscribe;

  private async connect(intent: OnlineIntent) {
    try {
      let room: Room;
      if (intent.kind === 'create') room = await this.client.create('count', intent.options);
      else if (intent.kind === 'join') room = await this.client.joinById(intent.code.toUpperCase(), intent.options);
      else if (intent.kind === 'quick') room = await this.client.joinOrCreate('count', { ...intent.options, isPublic: true });
      else room = await this.client.reconnect(intent.token);
      this.attach(room);
    } catch (e) {
      sessionStorage.removeItem(RESUME_KEY);
      this.store.set({ status: 'error', error: friendly(e) });
    }
  }

  private attach(room: Room) {
    this.room = room;
    sessionStorage.setItem(RESUME_KEY, room.reconnectionToken);
    this.store.set({ status: 'open', error: null });
    room.onMessage('lobby', (l: LobbyView) => this.store.set({ lobby: l }));
    room.onMessage('game', (u: GameUpdate) => this.store.game(u));
    room.onMessage('chat', (m: ChatMessage) => this.store.chat(m));
    room.onMessage('ack', (a: { ok: boolean; error?: string }) => { if (!a.ok) this.store.set({ lastError: a.error ?? 'That move was not allowed' }); });
    room.onMessage('error', (e: { message: string }) => this.store.set({ lastError: e.message }));
    room.onLeave(code => {
      if (this.left || code === 4000) { this.store.set({ status: 'closed' }); return; }
      void this.reconnect(room.reconnectionToken);
    });
  }

  /** Reconnect with backoff for up to ~60s (the server holds the seat that long). */
  private async reconnect(token: string) {
    this.store.set({ status: 'reconnecting' });
    const t0 = Date.now();
    for (let attempt = 0; Date.now() - t0 < 58_000 && !this.left; attempt++) {
      await new Promise(r => setTimeout(r, Math.min(500 * 2 ** attempt, 5000)));
      try { this.attach(await this.client.reconnect(token)); return; } catch { /* keep trying */ }
    }
    if (!this.left) this.store.set({ status: 'error', error: 'Lost the connection to the table. A bot has taken your seat.' });
  }

  send(msg: ClientMsg) { const { t, ...rest } = msg; this.room?.send(t, rest); }

  act(action: Action) {
    const v = this.store.get().view;
    this.room?.send('act', { actionId: `${Date.now().toString(36)}-${++this.ids}-${Math.random().toString(36).slice(2, 8)}`, seq: v?.seq ?? -1, action });
  }

  leave() {
    this.left = true;
    sessionStorage.removeItem(RESUME_KEY);
    void this.room?.leave(true);
    this.store.set({ status: 'closed' });
  }

  static resumeToken() { return sessionStorage.getItem(RESUME_KEY); }

  static async checkCode(code: string): Promise<'ok' | 'missing' | 'full' | 'started' | 'offline'> {
    try {
      const r = await fetch(`${serverHttp()}/api/rooms/${encodeURIComponent(code)}`);
      if (r.status === 404) return 'missing';
      const j = await r.json();
      if (j.locked) return j.clients >= j.maxClients ? 'full' : 'started';
      return 'ok';
    } catch { return 'offline'; }
  }
}

function friendly(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e ?? '');
  if (/full/i.test(m)) return 'That table is full.';
  if (/already started/i.test(m)) return 'That match has already started.';
  if (/not found|invalid|expired/i.test(m)) return 'That table does not exist any more.';
  if (/already in this room/i.test(m)) return 'You are already at that table on another device.';
  if (/ECONNREFUSED|Failed to fetch|NetworkError|network/i.test(m) || !m) return 'Can\'t reach the COUNT server. Check your connection, or play Practice offline.';
  return m;
}
