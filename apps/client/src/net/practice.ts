import { DEFAULT_TIMING, Table, type Action, type ChatMessage, type Character, type ClientMsg, type GameUpdate, type HouseRules, type LobbyView, type MatchMode } from '@count/engine';
import { Store, type GameConn } from './store';

/**
 * Solo practice: the same Table that runs online games (rules, bots, jump windows) runs on this device.
 * Bots play through the same PlayerView + private events a human gets, so they can't cheat.
 * There's no turn clock in practice; the 3-second jump window still runs. Works offline.
 */
export class PracticeConn implements GameConn {
  private store = new Store('practice');
  private table: Table | null = null;
  private stopped = false;
  private me: { playerId: string; secret: string; name: string; character: Character };
  private actionIds = 0;

  constructor(me: { id: string; name: string; character: Character }, private opts: { bots: number; mode: MatchMode; difficulty: 'easy' | 'normal'; rules?: Partial<HouseRules> }) {
    this.me = { playerId: `${me.id}`.padEnd(8, '0'), secret: 'practice-local-secret', name: me.name, character: me.character };
    this.start();
  }
  get = this.store.get;
  subscribe = this.store.subscribe;

  private start() {
    this.table?.dispose();
    const t = new Table('SOLO', false, {
      send: (_id, type, payload) => {
        if (this.stopped) return;
        if (type === 'lobby') this.store.set({ lobby: { ...(payload as LobbyView), status: 'playing' } });
        else if (type === 'game') this.store.game(payload as GameUpdate);
        else if (type === 'chat') this.store.chat(payload as ChatMessage);
        else if (type === 'ack') { const a = payload as { ok: boolean; error?: string }; if (!a.ok) this.store.set({ lastError: a.error ?? 'That move was not allowed' }); }
        else if (type === 'error') this.store.set({ lastError: (payload as { message: string }).message });
      },
      setTimeout: (fn, ms) => { const h = setTimeout(fn, ms); return { clear: () => clearTimeout(h) }; },
      now: () => Date.now(),
      random: Math.random,
    }, { ...DEFAULT_TIMING, turnMs: 0, peekMs: 0, roundEndMs: 0, autoFillMs: 0, botMinMs: 650, botMaxMs: 1200 }, this.opts.mode, this.opts.rules);
    t.botSkill = this.opts.difficulty;
    this.table = t;
    t.join(this.me);
    for (let i = 0; i < this.opts.bots; i++) t.handle(this.me.playerId, 'addBot', {});
    t.handle(this.me.playerId, 'ready', { ready: true });
    this.store.set({ status: 'open', chat: [] });
    t.handle(this.me.playerId, 'start', {});
  }

  act(action: Action) {
    this.table?.handle(this.me.playerId, 'act', { actionId: `p${++this.actionIds}`, seq: this.store.get().view?.seq ?? -1, action });
  }

  send(msg: ClientMsg) {
    if (msg.t === 'rematch') { this.start(); return; }
    const { t, ...rest } = msg;
    this.table?.handle(this.me.playerId, t, rest);
  }

  leave() { this.stopped = true; this.table?.dispose(); this.store.set({ status: 'closed' }); }
}
