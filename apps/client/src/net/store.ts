import type { Action, ChatMessage, ClientMsg, GameEvent, GameUpdate, LobbyView, MatchMode, PlayerView } from '@count/engine';

export type ConnStatus = 'connecting' | 'open' | 'reconnecting' | 'closed' | 'error';

export interface ConnSnapshot {
  kind: 'practice' | 'online';
  status: ConnStatus;
  error: string | null;
  lobby: LobbyView | null;
  view: PlayerView | null;
  /** server deadline translated to the local clock */
  deadline: number | null;
  chat: ChatMessage[];
  /** monotonically increasing batch of events, for transient UI (peek results, swaps, reveals) */
  eventBatch: { id: number; events: GameEvent[] };
  lastError: string | null;
}

export interface GameConn {
  voice?: import('./voice').Voice;
  get(): ConnSnapshot;
  subscribe(fn: () => void): () => void;
  send(msg: ClientMsg): void;
  act(action: Action): void;
  leave(): void;
}

export class Store {
  private snap: ConnSnapshot;
  private subs = new Set<() => void>();
  private batchId = 0;
  constructor(kind: ConnSnapshot['kind']) {
    this.snap = { kind, status: 'connecting', error: null, lobby: null, view: null, deadline: null, chat: [], eventBatch: { id: 0, events: [] }, lastError: null };
  }
  get = () => this.snap;
  subscribe = (fn: () => void) => { this.subs.add(fn); return () => { this.subs.delete(fn); }; };
  set(patch: Partial<ConnSnapshot>) { this.snap = { ...this.snap, ...patch }; this.subs.forEach(f => f()); }
  game(u: GameUpdate) {
    const skew = Date.now() - u.serverNow;
    this.set({
      view: u.view,
      deadline: u.deadline === null ? null : u.deadline + skew,
      eventBatch: u.events.length ? { id: ++this.batchId, events: u.events } : this.snap.eventBatch,
    });
  }
  chat(m: ChatMessage) { this.set({ chat: [...this.snap.chat.slice(-60), m] }); }
}

export const MODE_LABEL: Record<MatchMode, string> = { rounds3: '3 rounds', rounds5: '5 rounds', classic100: 'Classic to 100' };
