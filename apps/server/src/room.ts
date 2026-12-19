import { Room, type Client } from '@colyseus/core';
import { randomCode, Table, DEFAULT_TIMING, MAX_PLAYERS, type JoinOptions, type MatchMode, type MatchState } from '@count/engine';
import type { Storage } from './storage';

/** Server timing; tests shorten it. reconnectS is the transport's seat-hold window. */
export const TIMING = { ...DEFAULT_TIMING, reconnectS: 60 };
const usedCodes = new Set<string>();

export function newCode(): string {
  for (;;) { const c = randomCode(); if (!usedCodes.has(c)) { usedCodes.add(c); return c; } }
}

/** Colyseus adapter around the shared Table (packages/engine/src/table.ts). */
export class CountRoom extends Room {
  static storage: Storage;
  /** In-process registry, used by tests and ops tooling only. */
  static byCode = new Map<string, CountRoom>();
  maxClients = MAX_PLAYERS;
  private table!: Table;
  private code = '';
  private voice = new Map<Client, { start: number; frames: number }>();
  private memberOf = new Map<string, string>(); // sessionId -> member id
  private sessionOf = new Map<string, string>(); // member id -> sessionId

  onCreate(options: Partial<JoinOptions>) {
    this.code = newCode();
    this.roomId = this.code;
    CountRoom.byCode.set(this.code, this);
    const isPublic = !!options.isPublic;
    if (!isPublic) void this.setPrivate(true);
    this.setMetadata({ code: this.code, public: isPublic });
    this.table = new Table(this.code, isPublic, {
      send: (id, type, payload) => { const sid = this.sessionOf.get(id); const c = sid ? this.clients.find(x => x.sessionId === sid) : undefined; c?.send(type, payload); },
      setTimeout: (fn, ms) => this.clock.setTimeout(fn, ms),
      now: () => Date.now(),
      random: Math.random,
      onLock: locked => { if (locked) void this.lock(); else if (isPublic) void this.unlock(); },
      onRoundEnd: (g, seats, bots) => void this.recordRound(g, seats, bots),
      onMatchEnd: (g, seats, bots) => void this.recordMatch(g, seats, bots),
      onEmpty: () => this.disconnect(),
      onProfile: (id, secret, name, character) => void CountRoom.storage?.upsertProfile(id, secret, name, character).catch(() => undefined),
      onChatReport: report => void CountRoom.storage?.recordChatReport({
        ...report, text: report.message.text ?? '', emoji: report.message.emoji ?? null, messageAt: report.message.at,
      }).catch(() => undefined),
    }, TIMING, options.mode as MatchMode | undefined, options.rules);
    this.onMessage('*', (client, type, msg) => {
      const id = this.memberOf.get(client.sessionId);
      if (type === 'voice' || type === 'audio') {
        if (!id || isPublic || !this.table.game || this.sessionOf.get(id) !== client.sessionId) return;
        if (type === 'voice') {
          if (msg === true && !this.voice.has(client)) this.voice.set(client, { start: Date.now(), frames: 0 });
          if (msg === false) this.voice.delete(client);
          return;
        }
        const limit = this.voice.get(client);
        if (!limit || !(msg instanceof Uint8Array) || msg.length !== 1280) return;
        if (Date.now() - limit.start >= 1000) { limit.start = Date.now(); limit.frames = 0; }
        if (++limit.frames > 32) return;
        for (const peer of this.voice.keys()) {
          if (peer !== client && this.clients.includes(peer)) peer.send('audio', { from: id, data: msg });
        }
        return;
      }
      if (id) this.table.handle(id, String(type), msg);
    });
  }

  onAuth(_client: Client, options: Partial<JoinOptions>) {
    this.table.timing = TIMING;
    const err = this.table.canJoin(options);
    if (err) throw new Error(err);
    return true;
  }

  onJoin(client: Client, options: JoinOptions) {
    this.memberOf.set(client.sessionId, options.playerId);
    this.sessionOf.set(options.playerId, client.sessionId);
    this.table.join(options);
  }

  async onLeave(client: Client, code?: number) {
    this.voice.delete(client);
    const id = this.memberOf.get(client.sessionId);
    if (!id) return;
    this.memberOf.delete(client.sessionId);
    // Colyseus 0.18 exposes the WebSocket close code instead of the old
    // boolean. A normal close is an intentional leave; all other closes get
    // the reconnect grace period.
    const consented = code === 1000;
    if (consented) { this.table.leave(id); return; }
    this.table.dropped(id);
    try {
      const back = await this.allowReconnection(client, TIMING.reconnectS);
      this.memberOf.set(back.sessionId, id);
      this.sessionOf.set(id, back.sessionId);
      this.table.resumed(id);
    } catch {
      this.table.leave(id);
    }
  }

  onDispose() {
    usedCodes.delete(this.code);
    CountRoom.byCode.delete(this.code);
    this.table.dispose();
  }

  private async recordRound(g: MatchState, seats: string[], bots: Set<string>) {
    const s = CountRoom.storage;
    if (!s) return;
    const r = g.history[g.history.length - 1];
    await s.recordRound(seats.map((id, i) => ({ id, i })).filter(({ id }) => !bots.has(id))
      .map(({ id, i }) => ({ playerId: id, called: r.caller === i, callerFailed: r.caller === i && r.callerFailed, total: r.totals[i] }))).catch(() => undefined);
  }

  private async recordMatch(g: MatchState, seats: string[], bots: Set<string>) {
    const s = CountRoom.storage;
    if (!s) return;
    await s.recordMatch({
      roomCode: this.code, mode: g.config.mode, rounds: g.round, finishedAt: new Date(),
      players: seats.map((id, i) => ({ id, name: g.players[i].name, bot: bots.has(id), score: g.scores[i], winner: !!g.winners?.includes(i) })),
    }).catch(() => undefined);
  }

  /** Test hook: never exposed over the network. */
  _debugState() { return this.table.game; }
}
