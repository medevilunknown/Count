import { apply, createMatch, MAX_PLAYERS } from './engine';
import { BotBrain } from './bot';
import { viewFor } from './view';
import { CHAT_MAX, NAME_MAX, REACTIONS, type Character, type ChatMessage, type ClientMsg, type GameUpdate, type JoinOptions, type LobbyMember, type LobbyView } from './protocol';
import { DEFAULT_RULES, type Action, type Delivered, type GameEvent, type HouseRules, type MatchMode, type MatchState } from './types';

/**
 * One COUNT table: lobby, seats, bots, timers and the authoritative match.
 * Transport-agnostic: the Colyseus server and the in-page room host both drive this same class,
 * so online rules, bots and hidden-information delivery are identical everywhere.
 */
export interface TableHost {
  send(memberId: string, type: 'lobby' | 'game' | 'chat' | 'ack' | 'error', payload: unknown): void;
  setTimeout(fn: () => void, ms: number): { clear(): void };
  now(): number;
  random(): number;
  /** Called when the table should stop accepting new joins (match running) or open again. */
  onLock?(locked: boolean): void;
  onRoundEnd?(state: MatchState, seats: string[], bots: Set<string>): void;
  onMatchEnd?(state: MatchState, seats: string[], bots: Set<string>): void;
  /** No connected humans remain at a running match. */
  onEmpty?(): void;
  onProfile?(id: string, secret: string, name: string, character: Character): void;
  onChatReport?(report: { reporterId: string; reportedId: string; roomCode: string; message: ChatMessage }): void;
}

export interface TableTiming { turnMs: number; peekMs: number; roundEndMs: number; jumpMs: number; botMinMs: number; botMaxMs: number; autoFillMs: number }
export const DEFAULT_TIMING: TableTiming = { turnMs: 30_000, peekMs: 15_000, roundEndMs: 12_000, jumpMs: 3_000, botMinMs: 700, botMaxMs: 1400, autoFillMs: 20_000 };

export const CHARACTERS: Character[] = ['scout', 'seer', 'guardian', 'trickster'];
export const MODES: MatchMode[] = ['rounds3', 'rounds5', 'classic100'];
const BOT_NAMES = ['Bramble', 'Thistle', 'Hazel', 'Sorrel', 'Juniper', 'Fennel', 'Clover', 'Burdock'];
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export { MAX_PLAYERS };

export function randomCode(rand: () => number = Math.random): string {
  let c = '';
  for (let i = 0; i < 5; i++) c += CODE_ALPHABET[Math.floor(rand() * CODE_ALPHABET.length)];
  return c;
}

interface Member extends LobbyMember {
  secret: string;
  continued: boolean;
  brain: BotBrain | null;
  /** a bot that replaced a human mid-match */
  replaced: boolean;
}

const clean = (s: unknown, max: number) => (typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, max) : '');
const isCharacter = (c: unknown): c is Character => CHARACTERS.includes(c as Character);

export class Table {
  members: Member[] = [];
  hostId = '';
  mode: MatchMode = 'rounds3';
  rules: HouseRules = { ...DEFAULT_RULES };
  /** Skill for bots seated from now on. */
  botSkill: 'easy' | 'normal' = 'normal';
  game: MatchState | null = null;
  /** seat index -> member id, fixed when the match starts */
  seats: string[] = [];
  private pending = new Map<string, GameEvent[]>();
  private seenActions = new Map<string, Set<string>>();
  private deadline: number | null = null;
  private timer: { clear(): void } | null = null;
  private botTimer: { clear(): void } | null = null;
  private fillTimer: { clear(): void } | null = null;
  private chatTimes = new Map<string, number[]>();
  /** Short-lived evidence for the in-game report control. Chat is not retained
   *  by the game itself; only a user report is persisted by the server. */
  private recentChat = new Map<number, ChatMessage>();
  private botCount = 0;

  constructor(readonly code: string, readonly isPublic: boolean, private host: TableHost, public timing: TableTiming = { ...DEFAULT_TIMING }, mode?: MatchMode, rules?: Partial<HouseRules>) {
    if (mode && MODES.includes(mode)) this.mode = mode;
    if (rules) this.setRules(rules);
  }

  private setRules(r: Partial<HouseRules>) {
    for (const k of Object.keys(DEFAULT_RULES) as (keyof HouseRules)[]) if (typeof r?.[k] === 'boolean') this.rules[k] = r[k]!;
  }

  // ---------------------------------------------------------------- membership

  /** null when this identity may join; otherwise the reason. */
  canJoin(o: Partial<JoinOptions>): string | null {
    if (typeof o?.playerId !== 'string' || o.playerId.length < 8 || o.playerId.length > 64) return 'Missing player id';
    if (typeof o.secret !== 'string' || o.secret.length < 16 || o.secret.length > 128) return 'Missing player secret';
    const existing = this.members.find(m => m.id === o.playerId);
    if (existing && existing.secret !== o.secret) return 'That player is already in this room';
    if (!existing && this.game) return 'This match has already started';
    if (!existing && this.members.length >= MAX_PLAYERS) return 'This room is full';
    return null;
  }

  /** Adds or reconnects a member. Call canJoin first. */
  join(o: JoinOptions): string {
    let m = this.members.find(x => x.id === o.playerId);
    const name = clean(o.name, NAME_MAX) || 'Mouse';
    const character = isCharacter(o.character) ? o.character : 'scout';
    if (m) m.connected = true;
    else {
      m = { id: o.playerId, secret: o.secret, name, character, ready: false, bot: false, connected: true, continued: false, brain: null, replaced: false };
      this.members.push(m);
      if (!this.hostId || !this.members.some(x => x.id === this.hostId && !x.bot)) this.hostId = m.id;
      this.host.onProfile?.(m.id, m.secret, name, character);
      this.armAutoFill();
    }
    this.broadcastLobby();
    if (this.game) this.sendGame(m.id);
    return m.id;
  }

  /** Connection dropped; the seat is held until expire() or a rejoin. */
  dropped(id: string) {
    const m = this.member(id);
    if (!m) return;
    m.connected = false;
    this.broadcastLobby();
  }

  /** Reconnected through the transport's own resume path. */
  resumed(id: string) {
    const m = this.member(id);
    if (!m) return;
    m.connected = true;
    this.broadcastLobby();
    this.resend(id);
  }

  /** Deliberate leave, or the reconnect window ran out. */
  leave(id: string) {
    const m = this.member(id);
    if (!m) return;
    m.connected = false;
    if (this.game) this.botTakeover(m); else this.removeMember(id);
  }

  /** Re-send the lobby and current view to one member (after a reconnect or a resync request). */
  resend(id: string) {
    const m = this.member(id);
    if (!m) return;
    this.host.send(id, 'lobby', this.lobbyFor(id));
    if (this.game) this.sendGame(id, true);
  }

  dispose() { this.timer?.clear(); this.botTimer?.clear(); this.fillTimer?.clear(); }

  private member(id: string) { return this.members.find(x => x.id === id); }

  private removeMember(id: string) {
    this.members = this.members.filter(x => x.id !== id);
    if (this.hostId === id) this.hostId = this.members.find(x => !x.bot)?.id ?? '';
    this.broadcastLobby();
  }

  private botTakeover(m: Member) {
    if (m.bot) return;
    m.bot = true;
    m.replaced = true;
    m.name = `${m.name} (bot)`;
    const seat = this.seats.indexOf(m.id);
    m.brain = new BotBrain(seat, this.botSkill);
    if (this.game && seat >= 0) {
      this.game = { ...this.game, players: this.game.players.map((p, i) => (i === seat ? { ...p, bot: true, name: m.name } : p)) };
      this.flush();
    }
    if (this.hostId === m.id) this.hostId = this.members.find(x => !x.bot && x.connected)?.id ?? this.hostId;
    this.broadcastLobby();
    this.scheduleBots();
    if (!this.members.some(x => !x.bot && x.connected)) this.host.onEmpty?.();
  }

  private addBot(): boolean {
    if (this.members.length >= MAX_PLAYERS) return false;
    const n = this.botCount++;
    const used = new Set(this.members.map(x => x.character));
    const character = CHARACTERS.find(c => !used.has(c)) ?? CHARACTERS[n % 4];
    this.members.push({ id: `bot-${this.code}-${n}-${Math.floor(this.host.random() * 1e6)}`, secret: '', name: BOT_NAMES[n % BOT_NAMES.length], character, ready: true, bot: true, connected: true, continued: true, brain: null, replaced: false });
    return true;
  }

  /** Fill empty chairs with bots so the table has at least `upTo` players. */
  fillBots(upTo = 4) {
    let added = false;
    while (this.members.length < Math.min(upTo, MAX_PLAYERS) && this.addBot()) added = true;
    if (added) this.broadcastLobby();
    return added;
  }

  /** Quick-match tables fill themselves with bots if one person waits too long. */
  private armAutoFill() {
    if (!this.isPublic || this.game || this.fillTimer || !this.timing.autoFillMs) return;
    this.fillTimer = this.host.setTimeout(() => {
      this.fillTimer = null;
      if (!this.game && this.members.filter(m => !m.bot).length === 1) this.fillBots(4);
    }, this.timing.autoFillMs);
  }

  lobbyFor(youId: string): LobbyView {
    return {
      code: this.code, isPublic: this.isPublic, hostId: this.hostId, youId, mode: this.mode, rules: { ...this.rules },
      status: this.game ? 'playing' : 'lobby', maxPlayers: MAX_PLAYERS,
      members: this.members.map(({ id, name, character, ready, bot, connected }) => ({ id, name, character, ready, bot, connected })),
    };
  }

  private broadcastLobby() {
    for (const m of this.members) if (!m.bot && m.connected) this.host.send(m.id, 'lobby', this.lobbyFor(m.id));
  }

  private broadcastChat(payload: unknown) {
    for (const m of this.members) if (!m.bot && m.connected) this.host.send(m.id, 'chat', payload);
  }

  // ---------------------------------------------------------------- messages

  handle(id: string, type: string, raw: unknown) {
    const m = this.member(id);
    if (!m || m.bot) return;
    const msg = { ...(raw && typeof raw === 'object' ? raw : {}), t: type } as ClientMsg;
    const isHost = m.id === this.hostId;
    const err = (message: string) => this.host.send(id, 'error', { message });

    switch (msg.t) {
      case 'profile':
        if (this.game) return err('You can change your mouse between matches');
        m.name = clean(msg.name, NAME_MAX) || m.name;
        if (isCharacter(msg.character)) m.character = msg.character;
        this.host.onProfile?.(m.id, m.secret, m.name, m.character);
        return this.broadcastLobby();
      case 'ready':
        if (this.game) return;
        m.ready = !!msg.ready;
        return this.broadcastLobby();
      case 'mode':
        if (!isHost || this.game) return err('Only the host can change the match length');
        if (!MODES.includes(msg.mode)) return err('Unknown match length');
        this.mode = msg.mode;
        return this.broadcastLobby();
      case 'rules':
        if (!isHost || this.game) return err('Only the host can change the rules');
        this.setRules(msg.rules ?? {});
        return this.broadcastLobby();
      case 'addBot':
        if (!isHost || this.game) return err('Only the host can add bots');
        if (!this.addBot()) return err('The table is full');
        return this.broadcastLobby();
      case 'fillBots':
        if (!isHost || this.game) return err('Only the host can add bots');
        if (!this.fillBots(4)) return err('The table is already full enough');
        return;
      case 'removeBot':
        if (!isHost || this.game) return err('Only the host can remove bots');
        if (!this.members.some(x => x.id === msg.id && x.bot)) return;
        return this.removeMember(msg.id);
      case 'start':
        return this.startMatch(m, err);
      case 'act':
        return this.act(m, msg);
      case 'continue':
        if (this.game?.phase !== 'ROUND_END') return;
        m.continued = true;
        if (this.members.filter(x => !x.bot && x.connected).every(x => x.continued)) this.nextRound();
        return;
      case 'rematch':
        if (!isHost) return err('Only the host can start a rematch');
        if (this.game?.phase !== 'MATCH_COMPLETE') return;
        this.game = null;
        this.seats = [];
        this.deadline = null;
        this.timer?.clear();
        this.members = this.members.filter(x => !x.replaced);
        for (const x of this.members) { x.ready = x.bot; x.continued = false; x.brain = null; }
        this.host.onLock?.(false);
        return this.broadcastLobby();
      case 'chat': {
        if (!this.rateOk(m.id)) return err('Slow down a little');
        const text = clean(msg.text, CHAT_MAX);
        if (text) this.sendChat({ from: m.id, name: m.name, text, at: this.host.now() });
        return;
      }
      case 'react':
        if (!this.rateOk(m.id)) return;
        if (REACTIONS.includes(msg.emoji as (typeof REACTIONS)[number])) this.sendChat({ from: m.id, name: m.name, emoji: msg.emoji, at: this.host.now() });
        return;
      case 'reportChat': {
        const at = typeof msg.messageAt === 'number' ? msg.messageAt : 0;
        const report = this.recentChat.get(at);
        if (!report || report.from !== msg.reportedId || report.from === m.id) return err('That message can no longer be reported');
        this.host.onChatReport?.({ reporterId: m.id, reportedId: report.from, roomCode: this.code, message: report });
        return this.host.send(m.id, 'ack', { ok: true });
      }
      default:
        return err('Unknown message');
    }
  }

  private rateOk(id: string) {
    const now = this.host.now();
    const times = (this.chatTimes.get(id) ?? []).filter(t => now - t < 10_000);
    if (times.length >= 6) return false;
    times.push(now);
    this.chatTimes.set(id, times);
    return true;
  }

  private sendChat(message: ChatMessage) {
    this.recentChat.set(message.at, message);
    // Keep enough context for a player to report a recent message without
    // turning normal game chat into a server-side chat archive.
    while (this.recentChat.size > 100) this.recentChat.delete(this.recentChat.keys().next().value!);
    this.broadcastChat(message);
  }

  private startMatch(m: Member, err: (s: string) => void) {
    if (m.id !== this.hostId) return err('Only the host can start');
    if (this.game) return err('The match has started');
    if (this.members.length < 2) return err('You need at least 2 players');
    if (this.members.some(x => !x.bot && !x.ready)) return err('Everyone must be ready');
    this.fillTimer?.clear();
    this.fillTimer = null;
    this.seats = this.members.map(x => x.id);
    const seed = (this.host.random() * 2 ** 32) >>> 0;
    const { state, events } = createMatch(this.members.map(x => ({ id: x.id, name: x.name, character: x.character, bot: x.bot })), { mode: this.mode, seed, rules: { ...this.rules } });
    this.game = state;
    for (const x of this.members) { x.continued = false; x.brain = x.bot ? new BotBrain(this.seats.indexOf(x.id), this.botSkill) : null; }
    this.host.onLock?.(true);
    this.dispatch(events);
    this.armTimer();
    this.broadcastLobby();
    this.flush();
  }

  private act(m: Member, msg: Extract<ClientMsg, { t: 'act' }>) {
    const nack = (error: string) => this.host.send(m.id, 'ack', { actionId: typeof msg.actionId === 'string' ? msg.actionId.slice(0, 64) : null, ok: false, error });
    if (!this.game) return nack('No match is running');
    if (typeof msg.actionId !== 'string' || !msg.actionId || msg.actionId.length > 64) return nack('Missing action id');
    const seen = this.seenActions.get(m.id) ?? new Set<string>();
    this.seenActions.set(m.id, seen);
    if (seen.has(msg.actionId)) return this.host.send(m.id, 'ack', { actionId: msg.actionId, ok: true, duplicate: true });
    // Stale-view protection for turn actions. The opening peek, jumps and passes are order-independent:
    // the first valid jump wins, and a late one is refused without penalty.
    const t = msg.action?.type;
    if (t !== 'peekDone' && t !== 'jump' && t !== 'pass' && msg.seq !== this.game.seq) return nack('The table changed; try again');
    if (t === 'jump' && this.game.phase !== 'JUMP') return nack('Too late: the jump window closed');
    const seat = this.seats.indexOf(m.id);
    if (seat < 0) return nack('You are not seated');
    const ok = this.applyAction(seat, msg.action);
    if (ok !== true) return nack(ok);
    seen.add(msg.actionId);
    if (seen.size > 500) seen.delete(seen.values().next().value!);
    this.host.send(m.id, 'ack', { actionId: msg.actionId, ok: true });
  }

  /** The only place the authoritative state changes. Synchronous, so actions are atomic. */
  applyAction(actor: number | 'system', action: Action): true | string {
    if (!this.game) return 'No match is running';
    const r = apply(this.game, actor, action);
    if (!r.ok) return r.error;
    const before = this.game;
    this.game = r.state;
    this.dispatch(r.events);
    this.afterChange(before);
    return true;
  }

  private botIds() { return new Set(this.members.filter(m => m.bot).map(m => m.id)); }

  private afterChange(before: MatchState) {
    const g = this.game!;
    if (g.phase !== before.phase || g.current !== before.current || g.stage !== before.stage || g.round !== before.round) this.armTimer();
    if (g.phase === 'ROUND_END' && before.phase !== 'ROUND_END') { for (const x of this.members) x.continued = x.bot; this.host.onRoundEnd?.(g, this.seats, this.botIds()); }
    if (g.phase === 'MATCH_COMPLETE' && before.phase !== 'MATCH_COMPLETE') { this.host.onMatchEnd?.(g, this.seats, this.botIds()); this.host.onLock?.(false); }
    this.flush();
  }

  private nextRound() {
    if (this.game?.phase !== 'ROUND_END') return;
    this.applyAction('system', { type: 'nextRound' });
  }

  // ---------------------------------------------------------------- delivery

  private dispatch(events: Delivered[]) {
    for (const { to, event } of events) {
      const ids = to === 'all' ? this.seats : [this.seats[to]];
      for (const id of ids) {
        if (!id) continue;
        if (!this.pending.has(id)) this.pending.set(id, []);
        this.pending.get(id)!.push(event);
        this.member(id)?.brain?.observe(event);
      }
    }
  }

  /** Sends each seated player their own view plus only the events addressed to them. */
  private flush() {
    for (const id of this.seats) this.sendGame(id);
    this.scheduleBots();
  }

  private sendGame(id: string, resync = false) {
    if (!this.game) return;
    const m = this.member(id);
    const seat = this.seats.indexOf(id);
    if (!m || seat < 0) return;
    const events = resync ? [] : this.pending.get(id) ?? [];
    if (!resync) this.pending.set(id, []);
    if (m.bot || !m.connected) return;
    const update: GameUpdate = { view: viewFor(this.game, seat), events, deadline: this.deadline, serverNow: this.host.now() };
    this.host.send(id, 'game', update);
  }

  // ---------------------------------------------------------------- timers & bots

  private armTimer() {
    this.timer?.clear();
    this.timer = null;
    const g = this.game;
    if (!g) { this.deadline = null; return; }
    let ms: number | null = null;
    let fire: (() => void) | null = null;
    if (g.phase === 'PRIVATE_PEEK') { ms = this.timing.peekMs; fire = () => this.applyAction('system', { type: 'peekDone' }); }
    else if (g.phase === 'TURN') { ms = this.timing.turnMs; fire = () => this.applyAction('system', { type: 'timeout' }); }
    else if (g.phase === 'JUMP') { ms = this.timing.jumpMs; fire = () => this.applyAction('system', { type: 'closeJump' }); }
    else if (g.phase === 'ROUND_END') { ms = this.timing.roundEndMs; fire = () => this.nextRound(); }
    // A zero duration means no clock for that phase (practice games wait for the player).
    if (!ms || !fire) { this.deadline = null; return; }
    this.deadline = this.host.now() + ms;
    this.timer = this.host.setTimeout(fire, ms);
  }

  private scheduleBots() {
    const g = this.game;
    if (!g || g.phase === 'MATCH_COMPLETE' || this.botTimer) return;
    const decisions = this.members.filter(m => m.brain).map(m => ({ m, a: m.brain!.decide(viewFor(g, this.seats.indexOf(m.id))) })).filter(x => x.a);
    if (!decisions.length) return;
    // In a jump window, bots that won't jump pass straight away; a bot that will jump waits a human-like moment.
    const jumping = g.phase === 'JUMP' && decisions.some(x => x.a!.type === 'jump');
    const span = this.timing.botMaxMs - this.timing.botMinMs;
    const delay = g.phase === 'PRIVATE_PEEK' ? Math.min(400, this.timing.botMinMs) : g.phase === 'JUMP'
      ? (jumping ? Math.min(this.timing.jumpMs * 0.8, this.timing.botMinMs + this.host.random() * span * 1.2) : Math.min(150, this.timing.botMinMs))
      : this.timing.botMinMs + this.host.random() * span;
    this.botTimer = this.host.setTimeout(() => {
      this.botTimer = null;
      const st = this.game;
      if (!st) return;
      if (st.phase === 'JUMP' || st.phase === 'PRIVATE_PEEK') {
        // Every bot acts once (all finish peeking together; in a jump window the first valid jump closes it).
        const startSeq = st.seq;
        for (const m of this.members) {
          if (!this.game || this.game.phase !== st.phase || this.game.seq < startSeq) break;
          if (!m.brain) continue;
          const seat = this.seats.indexOf(m.id);
          const a = m.brain.decide(viewFor(this.game, seat));
          if (a) this.applyAction(seat, a);
        }
        this.scheduleBots();
        return;
      }
      for (const m of this.members) {
        if (!m.brain) continue;
        const seat = this.seats.indexOf(m.id);
        const a = m.brain.decide(viewFor(st, seat));
        if (a) {
          if (this.applyAction(seat, a) !== true) this.applyAction('system', { type: 'timeout' });
          return;
        }
      }
    }, delay);
  }
}
