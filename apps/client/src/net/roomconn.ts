import { MAX_PLAYERS, randomCode, Table, type Action, type ChatMessage, type ClientMsg, type GameUpdate, type HouseRules, type JoinOptions, type LobbyView, type MatchMode } from '@count/engine';
import { chunks, makeKeys, open, OUTBOX_KEEP, pageRoom, Reassembler, seal, sharedKey, TOPIC, type Chunk, type KeyPair, type LobbyRoom, type Outbox, type RoomLike, type RoomPeer } from './roomlink';
import { Store, type GameConn } from './store';

/**
 * Online play inside the claude.ai page, with no game server: the player who creates the table hosts it.
 * The host's page runs the same Table (rules, bots, timers, private delivery) the Colyseus server runs.
 * Guests talk to the host over the page room; every private payload is encrypted host<->guest.
 * The host's own device is the referee, so it holds the full deck (see RULES.md §10 / DECISIONS.md).
 */

const roomName = (code: string) => `count-${code.toLowerCase()}`;
type HostMsg = { k: 'lobby' | 'game' | 'chat' | 'ack' | 'error' | 'closed'; p: unknown };
type GuestMsg = { k: 'hello'; o: JoinOptions } | { k: 'msg'; t: string; p: unknown } | { k: 'sync' } | { k: 'bye' };

function onStore(store: Store, k: HostMsg['k'], p: unknown) {
  if (k === 'lobby') store.set({ lobby: p as LobbyView });
  else if (k === 'game') store.game(p as GameUpdate);
  else if (k === 'chat') store.chat(p as ChatMessage);
  else if (k === 'ack') { const a = p as { ok: boolean; error?: string }; if (!a.ok) store.set({ lastError: a.error ?? 'That move was not allowed' }); }
  else if (k === 'error') store.set({ lastError: (p as { message: string }).message });
  else if (k === 'closed') store.set({ status: 'error', error: 'The host closed the table.' });
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'timeout' })), ms);
    p.then(v => { clearTimeout(t); resolve(v); }, e => { clearTimeout(t); reject(e); });
  });
}

/** Runs async handlers strictly in arrival order (decryption is async; order matters). */
function serial() { let q: Promise<unknown> = Promise.resolve(); return (fn: () => Promise<unknown>) => { q = q.then(fn, fn).catch(() => undefined); }; }

let actionIds = 0;
const actionId = () => `${Date.now().toString(36)}-${++actionIds}`;

// ======================================================================================= host

interface Guest { peer: string; key: CryptoKey | null; keyFor: string; memberId: string | null; seen: number; leaveTimer: ReturnType<typeof setTimeout> | null }

export class RoomHostConn implements GameConn {
  private store = new Store('online');
  private table: Table;
  private room: RoomLike | null = null;
  private lobbyRoom: LobbyRoom | null = null;
  private keys: KeyPair | null = null;
  private guests = new Map<string, Guest>();
  private peerOfMember = new Map<string, string>();
  private msgIds = 0;
  private closed = false;
  private unsubs: (() => void)[] = [];
  readonly code: string;

  private queue = serial();
  private getLobby: () => Promise<LobbyRoom | null>;

  constructor(private me: JoinOptions, opts: { isPublic: boolean; mode?: MatchMode; rules?: Partial<HouseRules>; lobby?: () => Promise<LobbyRoom | null> }) {
    this.getLobby = opts.lobby ?? pageRoom;
    this.code = randomCode();
    this.table = new Table(this.code, opts.isPublic, {
      send: (id, type, payload) => this.deliver(id, type, payload),
      setTimeout: (fn, ms) => { const t = setTimeout(fn, ms); return { clear: () => clearTimeout(t) }; },
      now: () => Date.now(),
      random: Math.random,
      onLock: () => this.advertise(),
    }, undefined, opts.mode, opts.rules);
    void this.start(opts.isPublic);
  }
  get = this.store.get;
  subscribe = this.store.subscribe;

  private async start(isPublic: boolean) {
    // The table exists on this device straight away: you can add bots and play even before
    // (or without) the page's live room connecting. Friends light up when it does.
    this.table.join(this.me);
    this.store.set({ status: 'open', error: null });
    const lobby = await withTimeout(this.getLobby(), 12_000).catch(() => null);
    if (this.closed) return;
    if (!lobby) { this.notice('Couldn\'t reach the online service, so friends can\'t join right now. You can still play with bots.'); return; }
    try {
      this.lobbyRoom = lobby;
      this.keys = await makeKeys();
      this.room = await withTimeout(lobby.join(roomName(this.code)), 12_000);
      if (this.closed) { void this.room.leave?.(); return; }
      this.unsubs.push(this.room.onPeers(c => this.queue(() => this.onPeers(c.peers))));
      void this.room.presence({ role: 'host', pub: this.keys.pub, v: 1 }).catch(() => this.notice('Couldn\'t announce your table to friends. Try creating it again.'));
      if (isPublic) this.advertise();
      // Hosting needs Contributor (or Editor) access to this page to send to guests.
      await this.room.emit(TOPIC, { to: '-', i: 'probe', c: 0, n: 1, iv: '', d: '' }).catch(e => {
        if ((e as { code?: string })?.code === 'not_permitted') this.notice('Friends can join tables you\'re in, but hosting one needs Contributor access to this page. Ask the page owner, or join a friend\'s table. You can still play with bots here.');
      });
    } catch (e) {
      const code = (e as { code?: string })?.code ?? 'timeout';
      this.notice(code === 'not_permitted'
        ? 'Live tables aren\'t available on this page for your account. You can still play with bots.'
        : `Couldn't connect friends to this table (${code}). You can still play with bots, or try again in a moment.`);
    }
  }

  /** A problem that doesn't stop the table: shown in the lobby, the table keeps working. */
  private notice(msg: string) { if (!this.closed) this.store.set({ lastError: msg }); }

  /** Public tables announce themselves in the page lobby so Quick match can find them. */
  private advertise() {
    if (!this.lobbyRoom || !this.table.isPublic) return;
    const open = !this.table.game && this.table.members.length < MAX_PLAYERS;
    void this.lobbyRoom.presence({ table: open ? { c: this.code, n: this.table.members.length } : null }).catch(() => undefined);
  }

  private async onPeers(peers: readonly RoomPeer[]) {
    if (!this.keys || this.closed) return;
    const here = new Set<string>();
    for (const p of peers) {
      if (p.isMe || p.presence?.role !== 'guest' || typeof p.presence.pub !== 'string') continue;
      here.add(p.peer);
      let g = this.guests.get(p.peer);
      if (!g || g.keyFor !== p.presence.pub) {
        g = { peer: p.peer, key: null, keyFor: p.presence.pub, memberId: g?.memberId ?? null, seen: 0, leaveTimer: null };
        this.guests.set(p.peer, g);
        try { g.key = await sharedKey(this.keys, p.presence.pub); } catch { continue; }
      }
      const out = Array.isArray(p.presence.out) ? (p.presence.out as Outbox[]) : [];
      for (const o of out.filter(x => Number.isInteger(x?.n) && x.n > g!.seen).sort((a, b) => a.n - b.n)) {
        g.seen = o.n;
        if (!g.key) break;
        try { this.fromGuest(g, await open<GuestMsg>(g.key, o, `up:${p.peer}`)); } catch { /* forged or corrupt: ignore */ }
      }
    }
    // Guests whose page closed keep their seat for 60 s, then a bot takes it.
    for (const [peer, g] of this.guests) if (!here.has(peer) && g.memberId && !g.leaveTimer) {
      const id = g.memberId;
      this.table.dropped(id);
      g.leaveTimer = setTimeout(() => { if (this.peerOfMember.get(id) === peer) this.table.leave(id); this.guests.delete(peer); }, 60_000);
    }
  }

  private fromGuest(g: Guest, m: GuestMsg) {
    if (m.k === 'hello') {
      const o = m.o;
      const err = this.table.canJoin(o);
      if (err) { void this.toPeer(g, { k: 'error', p: { message: err, fatal: true } }); return; }
      const prev = this.peerOfMember.get(o.playerId);
      g.memberId = o.playerId;
      this.peerOfMember.set(o.playerId, g.peer);
      if (prev && prev !== g.peer) { const old = this.guests.get(prev); if (old?.leaveTimer) clearTimeout(old.leaveTimer); this.guests.delete(prev); }
      this.table.join(o);
      this.advertise();
      return;
    }
    if (!g.memberId) return;
    if (m.k === 'sync') this.table.resend(g.memberId);
    else if (m.k === 'bye') { this.table.leave(g.memberId); this.peerOfMember.delete(g.memberId); g.memberId = null; this.advertise(); }
    else if (m.k === 'msg' && typeof m.t === 'string') this.table.handle(g.memberId, m.t, m.p);
  }

  private deliver(memberId: string, type: string, payload: unknown) {
    if (memberId === this.me.playerId) { onStore(this.store, type as HostMsg['k'], payload); return; }
    const peer = this.peerOfMember.get(memberId);
    const g = peer ? this.guests.get(peer) : undefined;
    if (g) void this.toPeer(g, { k: type as HostMsg['k'], p: payload });
  }

  private async toPeer(g: Guest, m: HostMsg) {
    if (!this.room || !g.key) return;
    const s = await seal(g.key, m, `down:${g.peer}`);
    for (const ch of chunks(g.peer, `${++this.msgIds}`, s)) await this.room.emit(TOPIC, ch).catch(() => undefined);
  }

  send(msg: ClientMsg) { const { t, ...rest } = msg; this.table.handle(this.me.playerId, t, rest); }
  act(action: Action) { this.send({ t: 'act', actionId: actionId(), seq: this.store.get().view?.seq ?? -1, action }); }

  leave() {
    this.closed = true;
    for (const g of this.guests.values()) { if (g.leaveTimer) clearTimeout(g.leaveTimer); if (g.memberId) void this.toPeer(g, { k: 'closed', p: null }); }
    this.table.dispose();
    this.unsubs.forEach(u => u());
    void this.lobbyRoom?.presence({ table: null }).catch(() => undefined);
    setTimeout(() => void this.room?.leave?.(), 400);
    this.store.set({ status: 'closed' });
  }
}

// ======================================================================================= guest

export class RoomGuestConn implements GameConn {
  private store = new Store('online');
  private room: RoomLike | null = null;
  private keys: KeyPair | null = null;
  private key: CryptoKey | null = null;
  private hostPeer: string | null = null;
  private myPeer: string | null = null;
  private outbox: Outbox[] = [];
  private n = 0;
  private parts = new Reassembler();
  private lastHeard = Date.now();
  private left = false;
  private unsubs: (() => void)[] = [];
  private watchdog: ReturnType<typeof setInterval> | null = null;

  private queue = serial();
  constructor(private code: string, private me: JoinOptions, private getLobby: () => Promise<LobbyRoom | null> = pageRoom) { void this.start(); }
  get = this.store.get;
  subscribe = this.store.subscribe;

  private async start() {
    const lobby = await withTimeout(this.getLobby(), 12_000).catch(() => null);
    if (!lobby) { this.store.set({ status: 'error', error: 'Online play needs this page open in Claude, or the COUNT server.' }); return; }
    try {
      this.keys = await makeKeys();
      this.room = await withTimeout(lobby.join(roomName(this.code)), 12_000);
      await this.room.presence({ role: 'guest', pub: this.keys.pub, out: [], v: 1 });
      this.unsubs.push(this.room.on(TOPIC, m => this.queue(() => this.onMessage(m.data as Chunk, m.peer))));
      this.unsubs.push(this.room.onPeers(c => this.queue(() => this.onPeers(c.peers))));
      setTimeout(() => {
        if (!this.hostPeer && !this.left) this.store.set({ status: 'error', error: 'No table with that code is open right now. Check the code, and make sure the host still has COUNT open.' });
      }, 9000);
      this.watchdog = setInterval(() => {
        if (this.key && Date.now() - this.lastHeard > 7000) { this.lastHeard = Date.now(); void this.push({ k: 'sync' }); }
      }, 2000);
    } catch (e) {
      this.store.set({ status: 'error', error: `Couldn't reach that table (${(e as { code?: string })?.code ?? 'error'}).` });
    }
  }

  private async onPeers(peers: readonly RoomPeer[]) {
    if (!this.keys) return;
    this.myPeer ??= peers.find(p => p.isMe && p.sameTab)?.peer ?? null;
    const host = peers.find(p => p.presence?.role === 'host' && typeof p.presence.pub === 'string' && !p.isMe);
    if (!host) {
      if (this.hostPeer) { this.hostPeer = null; this.key = null; this.store.set({ status: 'reconnecting' }); setTimeout(() => { if (!this.hostPeer && !this.left) this.store.set({ status: 'error', error: 'The host left, so the table closed.' }); }, 20_000); }
      return;
    }
    if (host.peer !== this.hostPeer) {
      this.hostPeer = host.peer;
      this.key = await sharedKey(this.keys, host.presence.pub as string);
      this.store.set({ status: 'open', error: null });
      await this.push({ k: 'hello', o: this.me });
    }
  }

  private async onMessage(ch: Chunk, from: string) {
    if (!ch || from !== this.hostPeer || !this.key || !this.myPeer || ch.to !== this.myPeer) return;
    const sealed = this.parts.add(ch);
    if (!sealed) return;
    try {
      const m = await open<HostMsg>(this.key, sealed, `down:${this.myPeer}`);
      this.lastHeard = Date.now();
      if (m.k === 'error' && (m.p as { fatal?: boolean }).fatal) { this.store.set({ status: 'error', error: (m.p as { message: string }).message }); return; }
      onStore(this.store, m.k, m.p);
    } catch { /* not for us, or tampered */ }
  }

  private async push(m: GuestMsg) {
    if (!this.room || !this.key || !this.myPeer) return;
    const s = await seal(this.key, m, `up:${this.myPeer}`);
    let box = [...this.outbox, { n: ++this.n, ...s }].slice(-OUTBOX_KEEP);
    // Presence is capped at 4 KiB: keep as many recent messages as fit (the newest always does).
    while (box.length > 1 && JSON.stringify(box).length > 3600) box = box.slice(1);
    this.outbox = box;
    await this.room.presence({ out: this.outbox }).catch(() => undefined);
  }

  send(msg: ClientMsg) { const { t, ...rest } = msg; void this.push({ k: 'msg', t, p: rest }); }
  act(action: Action) { this.send({ t: 'act', actionId: actionId(), seq: this.store.get().view?.seq ?? -1, action }); }

  leave() {
    this.left = true;
    void this.push({ k: 'bye' });
    if (this.watchdog) clearInterval(this.watchdog);
    this.unsubs.forEach(u => u());
    setTimeout(() => void this.room?.leave?.(), 600);
    this.store.set({ status: 'closed' });
  }
}

/** Quick match on the page: join an open public table someone is advertising, or host a new one. */
export async function findPublicTable(getLobby: () => Promise<LobbyRoom | null> = pageRoom, waitMs = 1800): Promise<string | null> {
  const lobby = await getLobby();
  if (!lobby) return null;
  const deadline = Date.now() + waitMs;
  while (Date.now() < deadline) {
    const t = lobby.peers().map(p => p.presence?.table as { c?: string; n?: number } | null | undefined)
      .filter((x): x is { c: string; n: number } => !!x && typeof x.c === 'string' && /^[A-Z2-9]{5}$/.test(x.c) && typeof x.n === 'number' && x.n < MAX_PLAYERS)
      .sort((a, b) => b.n - a.n)[0];
    if (t) return t.c;
    await new Promise(r => setTimeout(r, 300));
  }
  return null;
}
