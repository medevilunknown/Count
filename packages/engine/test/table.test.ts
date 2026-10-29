import { describe, expect, it } from 'vitest';
import { Table, type TableHost } from '../src/table';
import type { GameUpdate, LobbyView } from '../src/protocol';
import { next } from '../src/rng';

/** A deterministic host: manual clock, seeded randomness, recorded deliveries. */
function fakeHost(seed = 7) {
  let now = 0;
  const timers: { at: number; fn: () => void; dead: boolean }[] = [];
  const sent: { to: string; type: string; payload: unknown }[] = [];
  let st = seed;
  const rand = () => { const [v, n] = next(st); st = n; return v; };
  let ended = false;
  const host: TableHost = {
    send: (to, type, payload) => { sent.push({ to, type, payload }); },
    setTimeout: (fn, ms) => { const t = { at: now + ms, fn, dead: false }; timers.push(t); return { clear: () => { t.dead = true; } }; },
    now: () => now,
    random: () => rand(),
    onMatchEnd: () => { ended = true; },
  };
  /** Advance time, firing timers in order. */
  const advance = (ms: number) => {
    const end = now + ms;
    for (;;) {
      const next = timers.filter(t => !t.dead && t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      next.dead = true;
      now = next.at;
      next.fn();
    }
    now = end;
  };
  return { host, sent, advance, ended: () => ended, lastLobby: (to: string) => [...sent].reverse().find(s => s.to === to && s.type === 'lobby')?.payload as LobbyView | undefined };
}

const human = (n: number) => ({ playerId: `player-${n}-xxxxxx`, secret: `secret-${n}-xxxxxxxxxxxxxx`, name: `Mouse ${n}`, character: 'seer' as const });

describe('Table', () => {
  it('lets the host fill empty chairs with bots, and only the host', () => {
    const f = fakeHost();
    const t = new Table('ABCDE', false, f.host);
    t.join(human(1));
    t.join(human(2));
    t.handle(human(2).playerId, 'fillBots', {});
    expect(f.sent.at(-1)).toMatchObject({ to: human(2).playerId, type: 'error' });
    t.handle(human(1).playerId, 'fillBots', {});
    const l = f.lastLobby(human(1).playerId)!;
    expect(l.members).toHaveLength(4);
    expect(l.members.filter(m => m.bot)).toHaveLength(2);
    expect(new Set(l.members.map(m => m.id)).size).toBe(4);
  });

  it('fills a quick-match table with bots after 20 s alone, but not a private one', () => {
    const pub = fakeHost();
    const a = new Table('PUBLC', true, pub.host);
    a.join(human(1));
    pub.advance(19_000);
    expect(a.members).toHaveLength(1);
    pub.advance(2_000);
    expect(a.members).toHaveLength(4);

    const priv = fakeHost();
    const b = new Table('PRIVT', false, priv.host);
    b.join(human(1));
    priv.advance(60_000);
    expect(b.members).toHaveLength(1);
  });

  it('does not auto-fill once a second person joins', () => {
    const f = fakeHost();
    const t = new Table('PUBLC', true, f.host);
    t.join(human(1));
    f.advance(5_000);
    t.join(human(2));
    f.advance(30_000);
    expect(t.members).toHaveLength(2);
  });

  it('plays a full match: one person with three bots; bots take over when the person leaves', () => {
    const f = fakeHost(11);
    const t = new Table('MATCH', false, f.host, undefined, 'rounds3');
    const me = human(1);
    t.join(me);
    t.handle(me.playerId, 'fillBots', {});
    t.handle(me.playerId, 'ready', { ready: true });
    t.handle(me.playerId, 'start', {});
    expect(t.game).not.toBeNull();

    // The person only ever receives their own projection.
    const updates = f.sent.filter(s => s.to === me.playerId && s.type === 'game').map(s => s.payload as GameUpdate);
    expect(updates.length).toBeGreaterThan(0);
    for (const u of updates) expect(JSON.stringify(u)).not.toContain('"deck"');

    // Let bots play a while with the person idle (their turns time out), then the person leaves.
    f.advance(120_000);
    t.leave(me.playerId);
    expect(t.members.find(m => m.id === me.playerId)?.bot).toBe(true);
    for (let i = 0; i < 400 && !f.ended(); i++) f.advance(60_000);
    expect(f.ended()).toBe(true);
    expect(t.game?.phase).toBe('MATCH_COMPLETE');
    t.dispose();
  });

  it('never sends a bot or another player a hidden card', () => {
    const f = fakeHost(3);
    const t = new Table('HIDDN', false, f.host);
    const a = human(1), b = human(2);
    t.join(a); t.join(b);
    t.handle(a.playerId, 'ready', { ready: true });
    t.handle(b.playerId, 'ready', { ready: true });
    t.handle(a.playerId, 'start', {});
    const bSeat = t.seats.indexOf(b.playerId);
    const toA = f.sent.filter(s => s.to === a.playerId && s.type === 'game').map(s => s.payload as GameUpdate);
    expect(toA.length).toBeGreaterThan(0);
    for (const u of toA) {
      expect(u.view.hands[bSeat].revealed).toBeNull();
      expect(JSON.stringify(u)).not.toContain('"deck":[');
      for (const e of u.events) expect(JSON.stringify(e)).not.toMatch(new RegExp(`"seat":${bSeat}.*"cards"`));
    }
    t.dispose();
  });

  it('the host sets CABO variations before the match; they reach the engine', () => {
    const f = fakeHost();
    const t = new Table('RULES', false, f.host);
    const a = human(1), b = human(2);
    t.join(a); t.join(b);
    t.handle(b.playerId, 'rules', { rules: { superJump: true } });
    expect(t.rules.superJump).toBe(false);
    t.handle(a.playerId, 'rules', { rules: { superJump: true, grid6: true, bogus: 1 } });
    expect(f.lastLobby(b.playerId)!.rules).toEqual({ peek89: false, superJump: true, grid6: true });
    t.handle(a.playerId, 'ready', { ready: true }); t.handle(b.playerId, 'ready', { ready: true });
    t.handle(a.playerId, 'start', {});
    expect(t.game!.config.rules.grid6).toBe(true);
    expect(t.game!.hands[0]).toHaveLength(6);
    t.dispose();
  });

  it('seats up to 8 players (two decks)', () => {
    const f = fakeHost();
    const t = new Table('EIGHT', false, f.host);
    t.join(human(1));
    for (let i = 0; i < 9; i++) t.handle(human(1).playerId, 'addBot', {});
    expect(t.members).toHaveLength(8);
    t.handle(human(1).playerId, 'ready', { ready: true });
    t.handle(human(1).playerId, 'start', {});
    expect(t.game!.deck.length + t.game!.discard.length + 32).toBe(108);
    t.dispose();
  });

  it('the jump window waits 3 s for a person, but closes at once when everyone passes', () => {
    const f = fakeHost(5);
    const t = new Table('JUMPS', false, f.host);
    const a = human(1), b = human(2);
    t.join(a); t.join(b);
    t.handle(a.playerId, 'ready', { ready: true }); t.handle(b.playerId, 'ready', { ready: true });
    t.handle(a.playerId, 'start', {});
    t.handle(a.playerId, 'act', { actionId: 'p1', seq: 0, action: { type: 'peekDone' } });
    t.handle(b.playerId, 'act', { actionId: 'p2', seq: 0, action: { type: 'peekDone' } });
    expect(t.game!.phase).toBe('JUMP');
    f.advance(2_900);
    expect(t.game!.phase).toBe('JUMP');
    f.advance(200);
    expect(t.game!.phase).toBe('TURN');
    // next window: both pass
    const cur = t.seats[t.game!.current];
    t.handle(cur, 'act', { actionId: 'd', seq: t.game!.seq, action: { type: 'draw' } });
    t.handle(cur, 'act', { actionId: 'x', seq: t.game!.seq, action: { type: 'discardHeld' } });
    if (t.game!.phase === 'TURN' && t.game!.stage === 'power') t.handle(cur, 'act', { actionId: 'y', seq: t.game!.seq, action: t.game!.pendingPower!.power === 'peek' ? { type: 'skipPower' } : { type: 'usePower', a: { seat: 0, slot: 0 }, b: { seat: 1, slot: 0 } } });
    expect(t.game!.phase).toBe('JUMP');
    t.handle(a.playerId, 'act', { actionId: 'q1', seq: -1, action: { type: 'pass' } });
    t.handle(b.playerId, 'act', { actionId: 'q2', seq: -1, action: { type: 'pass' } });
    expect(t.game!.phase).toBe('TURN');
    // a late jump is refused politely
    t.handle(a.playerId, 'act', { actionId: 'late', seq: -1, action: { type: 'jump', slot: 0 } });
    expect(f.sent.at(-1)).toMatchObject({ type: 'ack', payload: { ok: false, error: 'Too late: the jump window closed' } });
    t.dispose();
  });
});
