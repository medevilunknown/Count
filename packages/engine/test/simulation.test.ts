import { describe, expect, it } from 'vitest';
import { BotBrain } from '../src/bot';
import { apply, createMatch } from '../src/engine';
import type { Delivered, HouseRules, MatchMode, MatchState } from '../src/types';
import { viewFor } from '../src/view';
import { players, totalCards } from './helpers';

function deliver(bots: BotBrain[], events: Delivered[]) {
  for (const { to, event } of events) for (const b of bots) if (to === 'all' || to === b.seat) b.observe(event);
}

/** Plays a full match with bots only through PlayerViews + delivered events. Asserts invariants every step. */
function playOut(n: number, seed: number, mode: MatchMode = 'rounds3', rules?: Partial<HouseRules>) {
  let { state, events } = createMatch(players(n), { mode, seed, rules: { peek89: false, superJump: false, grid6: false, ...rules } });
  const deckSize = totalCards(state);
  let jumps = 0, fouls = 0, swaps = 0;
  const bots = Array.from({ length: n }, (_, i) => new BotBrain(i, i % 2 ? 'easy' : 'normal', mulberry(seed + i)));
  deliver(bots, events);
  let steps = 0, rejected = 0;
  while (state.phase !== 'MATCH_COMPLETE') {
    if (++steps > 5000) throw new Error('match did not finish');
    if (state.phase === 'ROUND_END') { ({ state, events } = step(state, 'system', { type: 'nextRound' })); deliver(bots, events); continue; }
    let acted = false;
    for (const b of bots) {
      const a = b.decide(viewFor(state, b.seat));
      if (!a) continue;
      const r = apply(state, b.seat, a);
      if (!r.ok) { rejected++; throw new Error(`bot ${b.seat} illegal ${JSON.stringify(a)}: ${r.error}`); }
      state = r.state; deliver(bots, r.events); acted = true;
      for (const e of r.events) { if (e.event.type === 'jumped') jumps++; if (e.event.type === 'jumpFoul') fouls++; if (e.event.type === 'swapped') swaps++; }
      check(state, deckSize);
      break;
    }
    if (!acted) throw new Error(`no bot acted in ${state.phase}/${state.stage}`);
  }
  return { state, steps, rejected, jumps, fouls, swaps };
}
const step = (s: MatchState, actor: 'system', a: { type: 'nextRound' }) => {
  const r = apply(s, actor, a);
  if (!r.ok) throw new Error(r.error);
  return r;
};
function check(s: MatchState, total: number) {
  expect(totalCards(s)).toBe(total);
  const ids = [...s.deck, ...s.discard, ...s.hands.flat().filter(Boolean), ...(s.held ? [s.held.card] : [])].map(x => x!.id);
  expect(new Set(ids).size).toBe(total);
}
function mulberry(a: number) { return () => { let t = (a += 0x6d2b79f5); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

describe('full matches with bots (2–8 players)', () => {
  for (const n of [2, 3, 4, 5, 6, 7, 8]) {
    it(`${n} players: bots only make legal moves and the match completes`, () => {
      for (let seed = 1; seed <= 15; seed++) {
        const { state, rejected } = playOut(n, seed * 97 + n);
        expect(rejected).toBe(0);
        expect(state.history).toHaveLength(3);
        expect(state.winners!.length).toBeGreaterThan(0);
        // cumulative score = sum of round points
        state.scores.forEach((v, i) => expect(v).toBe(state.history.reduce((t, h) => t + h.points[i], 0)));
      }
    });
  }
  it('bots jump, and never foul (they only jump cards they know)', () => {
    let jumps = 0, fouls = 0, swaps = 0;
    for (let seed = 1; seed <= 10; seed++) { const r = playOut(4, seed); jumps += r.jumps; fouls += r.fouls; swaps += r.swaps; }
    expect(jumps).toBeGreaterThan(5);
    expect(swaps).toBeGreaterThan(5);
    expect(fouls).toBe(0);
  });
  for (const rules of [{ peek89: true }, { superJump: true }, { grid6: true }, { peek89: true, superJump: true, grid6: true }]) {
    it(`variations ${JSON.stringify(rules)}: matches complete with only legal moves`, () => {
      for (let seed = 1; seed <= 8; seed++) for (const n of [2, 5, 8]) {
        const { state, rejected } = playOut(n, seed * 31 + n, 'rounds3', rules);
        expect(rejected).toBe(0);
        expect(state.phase).toBe('MATCH_COMPLETE');
      }
    });
  }
  it('classic-to-100 completes with bots', () => {
    const { state } = playOut(3, 5, 'classic100');
    expect(Math.max(...state.scores)).toBeGreaterThan(100);
  });
  it('same seed, same bots: identical match (replayable)', () => {
    expect(playOut(4, 1234).state).toEqual(playOut(4, 1234).state);
  });
});

describe('hidden information in PlayerView (rule 10)', () => {
  it('never contains deck contents, rng, card ids or face-down values', () => {
    let { state } = createMatch(players(4), { mode: 'rounds3', seed: 99 });
    const bots = [0, 1, 2, 3].map(i => new BotBrain(i));
    for (let k = 0; k < 200 && state.phase !== 'MATCH_COMPLETE'; k++) {
      for (let seat = 0; seat < 4; seat++) {
        const v = viewFor(state, seat);
        const json = JSON.stringify(v);
        expect(json).not.toMatch(/"id":\d/);
        expect(json).not.toMatch(/rng|"deck":/);
        if (state.phase === 'TURN' || state.phase === 'PRIVATE_PEEK') {
          expect(v.hands.every(h => h.revealed === null)).toBe(true);
          // only the drawer may see a deck-drawn card
          if (state.held?.from === 'deck' && seat !== state.current) expect(v.held!.card).toBeNull();
        }
      }
      if (state.phase === 'ROUND_END') { state = (apply(state, 'system', { type: 'nextRound' }) as { state: MatchState }).state; continue; }
      for (const b of bots) {
        const a = b.decide(viewFor(state, b.seat));
        if (a) { const r = apply(state, b.seat, a); if (r.ok) { state = r.state; r.events.forEach(e => (e.to === 'all' || e.to === b.seat) && bots.forEach(bb => (e.to === 'all' || e.to === bb.seat) && bb.observe(e.event))); } break; }
      }
    }
  });
  it('private events are only ever addressed to one seat', () => {
    const priv = new Set(['openingPeek', 'drawnCard', 'peekResult', 'spyResult']);
    // (penalty cards and swapped cards are never sent at all)
    let { state, events } = createMatch(players(3), { mode: 'rounds3', seed: 3, rules: { peek89: true, superJump: true, grid6: false } });
    const bots = [0, 1, 2].map(i => new BotBrain(i));
    const seen: Delivered[] = [...events];
    for (let k = 0; k < 300 && state.phase !== 'MATCH_COMPLETE'; k++) {
      if (state.phase === 'ROUND_END') { const r = apply(state, 'system', { type: 'nextRound' }); if (r.ok) { state = r.state; seen.push(...r.events); } continue; }
      for (const b of bots) { const a = b.decide(viewFor(state, b.seat)); if (a) { const r = apply(state, b.seat, a); if (r.ok) { state = r.state; seen.push(...r.events); r.events.forEach(e => bots.forEach(bb => (e.to === 'all' || e.to === bb.seat) && bb.observe(e.event))); } break; } }
    }
    for (const d of seen) if (priv.has(d.event.type)) expect(typeof d.to).toBe('number');
  });
});
