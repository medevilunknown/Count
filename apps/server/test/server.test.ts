import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, type Room } from '@colyseus/sdk';
import { startServer, type Running } from '../src/app';
import { CountRoom, TIMING } from '../src/room';
import type { GameUpdate, JoinOptions, LobbyView, MatchState } from '@count/engine';

let srv: Running;
let url: string;
beforeAll(async () => {
  TIMING.jumpMs = 200;
  Object.assign(TIMING, { turnMs: 1500, peekMs: 800, roundEndMs: 300, botMinMs: 5, botMaxMs: 10, reconnectS: 2 });
  srv = await startServer({ port: 0 });
  url = `http://127.0.0.1:${srv.port}`;
});
afterAll(async () => { await srv.close(); });

let n = 0;
const ident = (name: string): JoinOptions => ({ playerId: `player-${name}-${++n}-xxxxxxxx`, secret: `secret-${name}-${n}-0123456789abcdef`, name, character: 'scout' });

interface Probe { room: Room; lobby: LobbyView | null; game: GameUpdate | null; all: { type: string; msg: unknown }[]; acks: { actionId: string; ok: boolean; error?: string; duplicate?: boolean }[]; errors: string[] }
function probe(room: Room): Probe {
  const p: Probe = { room, lobby: null, game: null, all: [], acks: [], errors: [] };
  room.onMessage('*', (type, msg) => {
    p.all.push({ type: String(type), msg });
    if (type === 'lobby') p.lobby = msg as LobbyView;
    if (type === 'game') p.game = msg as GameUpdate;
    if (type === 'ack') p.acks.push(msg as Probe['acks'][number]);
    if (type === 'error') p.errors.push((msg as { message: string }).message);
  });
  return p;
}
const until = async (cond: () => unknown, ms = 4000, label = 'condition') => {
  const t0 = Date.now();
  while (!cond()) { if (Date.now() - t0 > ms) throw new Error(`timeout waiting for ${label}`); await new Promise(r => setTimeout(r, 10)); }
};
let aid = 0;
const act = (p: Probe, action: object, seq = p.game!.view.seq) => { const actionId = `a${++aid}`; p.room.send('act', { actionId, seq, action }); return actionId; };
const ackOf = async (p: Probe, id: string) => { await until(() => p.acks.find(a => a.actionId === id), 3000, `ack ${id}`); return p.acks.find(a => a.actionId === id)!; };
const debugState = async (code: string): Promise<MatchState> => CountRoom.byCode.get(code)!._debugState()!;

async function table(names: string[], bots = 0) {
  const host = probe(await new Client(url).create('count', ident(names[0])));
  await until(() => host.lobby);
  const code = host.lobby!.code;
  const others: Probe[] = [];
  for (const nm of names.slice(1)) others.push(probe(await new Client(url).joinById(code, ident(nm))));
  for (let i = 0; i < bots; i++) host.room.send('addBot');
  const all = [host, ...others];
  await until(() => host.lobby!.members.length === names.length + bots);
  for (const p of all) p.room.send('ready', { ready: true });
  await until(() => host.lobby!.members.filter(m => !m.bot).every(m => m.ready));
  return { host, others, all, code };
}

describe('lobby and rooms', () => {
  it('creates a private room with a 5-character code that others join by code', async () => {
    const host = probe(await new Client(url).create('count', ident('Ana')));
    await until(() => host.lobby);
    expect(host.lobby!.code).toMatch(/^[A-Z2-9]{5}$/);
    const b = probe(await new Client(url).joinById(host.lobby!.code, ident('Ben')));
    await until(() => host.lobby!.members.length === 2 && b.lobby);
    expect(b.lobby!.hostId).toBe(host.lobby!.youId);
    // private rooms never show up in quick match
    const q = await new Client(url).joinOrCreate('count', { ...ident('Quinn'), isPublic: true });
    expect(q.roomId).not.toBe(host.lobby!.code);
    await Promise.all([host.room.leave(), b.room.leave(), q.leave()]);
  });
  it('invite-code check endpoint answers 404 for unknown codes', async () => {
    const r = await fetch(`http://127.0.0.1:${srv.port}/api/rooms/ZZZZZ`);
    expect(r.status).toBe(404);
  });
  it('quick match puts two players in the same public room', async () => {
    const a = await new Client(url).joinOrCreate('count', { ...ident('Pub1'), isPublic: true });
    const b = await new Client(url).joinOrCreate('count', { ...ident('Pub2'), isPublic: true });
    expect(a.roomId).toBe(b.roomId);
    await Promise.all([a.leave(), b.leave()]);
  });
  it('only the host can change settings, add bots or start; start needs everyone ready', async () => {
    const host = probe(await new Client(url).create('count', ident('Hal')));
    await until(() => host.lobby);
    const g = probe(await new Client(url).joinById(host.lobby!.code, ident('Gus')));
    await until(() => g.lobby);
    g.room.send('mode', { mode: 'rounds5' });
    g.room.send('addBot');
    g.room.send('start');
    await until(() => g.errors.length >= 3);
    expect(g.errors.every(e => /host/i.test(e))).toBe(true);
    host.room.send('start');
    await until(() => host.errors.length);
    expect(host.errors[0]).toMatch(/ready/);
    await Promise.all([host.room.leave(), g.room.leave()]);
  });
  it('rejects joins without an identity, and impersonation with a wrong secret', async () => {
    const host = probe(await new Client(url).create('count', ident('Ivy')));
    await until(() => host.lobby);
    await expect(new Client(url).joinById(host.lobby!.code, { name: 'x' })).rejects.toBeTruthy();
    const me = ident('Jo');
    const jo = await new Client(url).joinById(host.lobby!.code, me);
    await expect(new Client(url).joinById(host.lobby!.code, { ...me, secret: 'wrong-secret-0123456789' })).rejects.toBeTruthy();
    await Promise.all([host.room.leave(), jo.leave()]);
  });
});

describe('hidden information over the wire', () => {
  it('each client only ever receives its own private events, and views never leak face-down cards', async () => {
    const { all, host, code } = await table(['A', 'B', 'C']);
    host.room.send('start');
    await until(() => all.every(p => p.game));
    const st = await debugState(code);
    for (const [seat, p] of all.entries()) {
      const peeks = p.all.filter(x => x.type === 'game').flatMap(x => (x.msg as GameUpdate).events).filter(e => e.type === 'openingPeek');
      expect(peeks).toHaveLength(1);
      const slots = (peeks[0] as { slots: { slot: number; card: { rank: string; suit: string } }[] }).slots;
      expect(slots.map(s => s.slot)).toEqual([1, 3]);
      expect(slots.map(s => s.card)).toEqual([1, 3].map(i => ({ rank: st.hands[seat][i]!.rank, suit: st.hands[seat][i]!.suit })));
    }
    // play some turns: everyone finishes peek, current player draws from deck
    for (const p of all) act(p, { type: 'peekDone' });
    await until(() => all.every(p => p.game!.view.phase === 'TURN'));
    const cur = all[host.game!.view.current];
    const id = act(cur, { type: 'draw', source: 'deck' });
    expect((await ackOf(cur, id)).ok).toBe(true);
    await until(() => all.every(p => p.game!.view.stage === 'holding'));
    for (const p of all) {
      const blob = JSON.stringify(p.all);
      expect(blob).not.toMatch(/"id":\d/);
      expect(blob).not.toMatch(/"rng"|"deck":\[/);
      const v = p.game!.view;
      expect(v.hands.every(h => h.revealed === null)).toBe(true);
      const drawn = p.all.filter(x => x.type === 'game').flatMap(x => (x.msg as GameUpdate).events).filter(e => e.type === 'drawnCard');
      if (p === cur) { expect(drawn).toHaveLength(1); expect(v.held!.card).not.toBeNull(); }
      else { expect(drawn).toHaveLength(0); expect(v.held!.card).toBeNull(); }
    }
    await Promise.all(all.map(p => p.room.leave()));
  });
});

describe('authoritative actions', () => {
  it('rejects out-of-turn, forged, stale and malformed actions; dedupes action ids', async () => {
    const { all, host } = await table(['P', 'Q']);
    host.room.send('start');
    await until(() => all.every(p => p.game));
    for (const p of all) act(p, { type: 'peekDone' });
    await until(() => all.every(p => p.game!.view.phase === 'TURN'));
    const cur = all[host.game!.view.current], other = all.find(p => p !== cur)!;
    const seq0 = cur.game!.view.seq;

    expect((await ackOf(other, act(other, { type: 'draw', source: 'deck' }))).error).toBe('Not your turn');
    expect((await ackOf(cur, act(cur, { type: 'draw', source: 'deck' }, seq0 - 1))).error).toMatch(/changed/);
    expect((await ackOf(cur, act(cur, { type: 'nextRound' }))).ok).toBe(false);
    expect((await ackOf(cur, act(cur, { type: 'timeout' }))).ok).toBe(false);
    expect((await ackOf(cur, act(cur, { type: 'replace', slot: 'x' }))).ok).toBe(false);
    expect((await ackOf(cur, act(cur, { type: 'teleport' }))).ok).toBe(false);
    cur.room.send('act', { seq: seq0, action: { type: 'draw', source: 'deck' } }); // no action id
    await until(() => cur.acks.some(a => a.actionId === null && !a.ok));
    expect(cur.game!.view.seq).toBe(seq0);

    // duplicate delivery of the same action id applies once
    const dup = `dup-${Date.now()}`;
    cur.room.send('act', { actionId: dup, seq: seq0, action: { type: 'draw', source: 'deck' } });
    cur.room.send('act', { actionId: dup, seq: seq0, action: { type: 'draw', source: 'deck' } });
    await until(() => cur.acks.filter(a => a.actionId === dup).length === 2);
    const acks = cur.acks.filter(a => a.actionId === dup);
    expect(acks[0].ok).toBe(true);
    expect(acks[1]).toMatchObject({ ok: true, duplicate: true });

    // two different actions racing for the same turn: only one wins
    await until(() => cur.game!.view.stage === 'holding');
    const s1 = cur.game!.view.seq;
    const r1 = act(cur, { type: 'discardHeld' }, s1), r2 = act(cur, { type: 'replace', slot: 0 }, s1);
    const results = [await ackOf(cur, r1), await ackOf(cur, r2)];
    expect(results.filter(r => r.ok)).toHaveLength(1);
    await Promise.all(all.map(p => p.room.leave()));
  });
});

describe('reconnection', () => {
  it('a dropped player reconnects to the same seat and gets their view back; bad tokens are refused', async () => {
    const { all, host } = await table(['R1', 'R2']);
    host.room.send('start');
    await until(() => all.every(p => p.game));
    const victim = all[1];
    const token = victim.room.reconnectionToken;
    const seat = victim.game!.view.seat;
    (victim.room.connection as unknown as { close: (c?: number) => void }).close(3001); // any non-consented close code (4000 means 'left on purpose')
    await until(() => host.lobby!.members.some(m => !m.connected), 3000, 'disconnect seen');
    const back = probe(await new Client(url).reconnect(token));
    await until(() => back.game, 3000, 'view after reconnect');
    expect(back.game!.view.seat).toBe(seat);
    await expect(new Client(url).reconnect(`${host.room.roomId}:not-a-real-token`)).rejects.toBeTruthy();
    await Promise.all([host.room.leave(), back.room.leave()]);
  });
});

describe('full match with server-operated bots', () => {
  it('a human and two bots finish a 3-round match; turn timer covers an idle human', async () => {
    TIMING.turnMs = 150;
    const { host, code } = await table(['Solo'], 2);
    host.room.send('start');
    await until(() => host.game?.view.phase === 'MATCH_COMPLETE', 30000, 'match complete');
    const st = await debugState(code);
    expect(st.history).toHaveLength(3);
    expect(host.game!.view.winners!.length).toBeGreaterThan(0);
    // the match was stored
    host.room.send('rematch');
    await until(() => host.lobby?.status === 'lobby', 3000, 'rematch lobby');
    await host.room.leave();
    TIMING.turnMs = 1500;
  }, 40000);
});
