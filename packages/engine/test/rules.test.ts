import { describe, expect, it } from 'vitest';
import { bottomSlots, freshDeck, powerOf, RANKS, SUITS, valueOf } from '../src/cards';
import { apply, createMatch, MAX_HAND, scoreRound } from '../src/engine';
import { viewFor } from '../src/view';
import { bad, c, ok, passAll, players, rig, start, totalCards, types } from './helpers';
import type { Card, MatchState } from '../src/types';

/** 3 players, seat 0 to play. Hands are 2×2 (slots 0 TL, 1 BL, 2 TR, 3 BR). */
function table(o: { hands?: (Card | null)[][]; deck?: Card[]; discard?: Card[]; current?: number; rules?: Parameters<typeof rig>[1]['rules']; n?: number } = {}) {
  const n = o.n ?? 3;
  const hands = o.hands ?? Array.from({ length: n }, () => [c('2'), c('3'), c('4'), c('5')]);
  return rig(start(n).state, { hands, deck: o.deck ?? [c('A'), c('A'), c('A'), c('A'), c('A'), c('K')], discard: o.discard ?? [c('Q', 'berry')], current: o.current, rules: o.rules });
}

describe('1. cards', () => {
  it('1.1 one deck: 54 unique cards, 52 suited + 2 Jokers; two decks for 6–8 players', () => {
    const d = freshDeck();
    expect(d).toHaveLength(54);
    expect(new Set(d.map(x => x.id)).size).toBe(54);
    expect(d.filter(x => x.rank === 'JK')).toHaveLength(2);
    for (const s of SUITS) expect(d.filter(x => x.suit === s)).toHaveLength(13);
    const d2 = freshDeck(2);
    expect(d2).toHaveLength(108);
    expect(new Set(d2.map(x => x.id)).size).toBe(108);
    expect(totalCards(start(5).state)).toBe(54);
    expect(totalCards(start(6).state)).toBe(108);
    expect(totalCards(start(8).state)).toBe(108);
  });
  it('1.2 values: A=1, 2–10 face value, J/Q/K=10, Joker=0, suits ignored', () => {
    const exp: Record<string, number> = { A: 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9, '10': 10, J: 10, Q: 10, K: 10 };
    for (const r of RANKS) for (const s of SUITS) expect(valueOf({ rank: r, suit: s })).toBe(exp[r]);
    expect(valueOf({ rank: 'JK', suit: 'joker' })).toBe(0);
    expect(valueOf(null)).toBe(0);
  });
  it('1.3 powers: 6/7 peek, 8/9 blind swap, nothing else', () => {
    for (const s of SUITS) for (const r of RANKS) {
      const p = powerOf({ rank: r, suit: s });
      expect(p).toBe(r === '6' || r === '7' ? 'peek' : r === '8' || r === '9' ? 'swap' : null);
    }
    expect(powerOf({ rank: 'JK', suit: 'joker' })).toBeNull();
  });
});

describe('2. setup', () => {
  for (const n of [2, 3, 4, 5, 6, 7, 8]) {
    it(`2.1 ${n} players: 4 cards each, 1 face-up discard, rest in the deck`, () => {
      const { state } = start(n);
      const total = n >= 6 ? 108 : 54;
      expect(state.hands).toHaveLength(n);
      for (const h of state.hands) { expect(h).toHaveLength(4); expect(h.every(Boolean)).toBe(true); }
      expect(state.discard).toHaveLength(1);
      expect(state.deck).toHaveLength(total - 4 * n - 1);
      expect(totalCards(state)).toBe(total);
      expect(state.phase).toBe('PRIVATE_PEEK');
    });
  }
  it('2.1 rejects fewer than 2 or more than 8 players', () => {
    expect(() => createMatch(players(1), { mode: 'rounds3', seed: 1 })).toThrow();
    expect(() => createMatch(players(9), { mode: 'rounds3', seed: 1 })).toThrow();
  });
  it('is deterministic for a seed', () => {
    expect(start(4, { seed: 7 }).state).toEqual(start(4, { seed: 7 }).state);
    expect(start(4, { seed: 7 }).state.hands).not.toEqual(start(4, { seed: 8 }).state.hands);
  });
  it('2.3 dealer rotates each round; the player after the dealer starts', () => {
    let { state } = start(3);
    expect(state.current).toBe((state.dealer + 1) % 3);
    const d1 = state.dealer;
    state = { ...rig(state, {}), phase: 'ROUND_END' };
    state = ok(state, 'system', { type: 'nextRound' }).state;
    expect(state.dealer).toBe((d1 + 1) % 3);
    expect(state.round).toBe(2);
  });
  it('2.4 each player privately receives exactly their bottom row', () => {
    const { state, events } = start(4);
    const peeks = events.filter(e => e.event.type === 'openingPeek');
    expect(peeks).toHaveLength(4);
    for (const p of peeks) {
      const seat = p.to as number;
      const ev = p.event as { slots: { slot: number; card: { rank: string } }[] };
      expect(ev.slots.map(x => x.slot)).toEqual([1, 3]);
      expect(ev.slots.map(x => x.card.rank)).toEqual([state.hands[seat][1]!.rank, state.hands[seat][3]!.rank]);
    }
    expect(bottomSlots(6)).toEqual([1, 3, 5]);
  });
  it('2.5 after everyone peeks, the first discard can be jumped; the player after the jumper begins', () => {
    let s = start(3).state;
    s.hands[2][0] = { ...s.hands[2][0]!, rank: s.discard[0].rank };
    for (const seat of [0, 1, 2]) s = ok(s, seat, { type: 'peekDone' }).state;
    expect(s.phase).toBe('JUMP');
    expect(s.jump!.opening).toBe(true);
    s = ok(s, 2, { type: 'jump', slot: 0 }).state;
    expect(s.phase).toBe('TURN');
    expect(s.current).toBe(0);
    expect(s.hands[2][0]).toBeNull();
  });
  it('2.5 if nobody jumps the first card, the player after the dealer begins', () => {
    let s = start(3).state;
    const first = s.current;
    s = ok(s, 'system', { type: 'peekDone' }).state;
    s = passAll(s).state;
    expect(s.phase).toBe('TURN');
    expect(s.current).toBe(first);
  });
});

describe('3. a turn', () => {
  it('3.1 draw: only the drawer sees the card; the discard pile can never be taken', () => {
    const s = table({ deck: [c('K'), c('3', 'berry')] });
    const r = ok(s, 0, { type: 'draw' });
    expect(r.state.held!.card.rank).toBe('3');
    const priv = r.events.find(e => e.event.type === 'drawnCard')!;
    expect(priv.to).toBe(0);
    expect(viewFor(r.state, 1).held!.card).toBeNull();
    expect(viewFor(r.state, 0).held!.card!.rank).toBe('3');
    expect(bad(s, 0, { type: 'draw', source: 'discard' as 'deck' })).toMatch(/only draw from the deck/);
  });
  it('3.2 replace: the drawn card takes that position; the old card goes face-up, with no power', () => {
    let s = table({ hands: [[c('2'), c('8'), c('4'), c('5')], [c('2'), c('3'), c('4'), c('5')], [c('2'), c('3'), c('4'), c('5')]], deck: [c('A', 'acorn')] });
    s = ok(s, 0, { type: 'draw' }).state;
    const r = ok(s, 0, { type: 'replace', slot: 1 });
    expect(r.state.hands[0][1]!.rank).toBe('A');
    expect(r.state.discard.at(-1)!.rank).toBe('8');
    expect(r.state.pendingPower).toBeNull();
    expect(r.state.phase).toBe('JUMP');
  });
  it('3.2 play: a non-power card goes face-up and the jump window opens', () => {
    let s = ok(table({ deck: [c('K')] }), 0, { type: 'draw' }).state;
    const r = ok(s, 0, { type: 'discardHeld' });
    expect(r.state.discard.at(-1)!.rank).toBe('K');
    expect(r.state.phase).toBe('JUMP');
    expect(types(r.events)).toContain('jumpOpen');
    s = passAll(r.state).state;
    expect(s.phase).toBe('TURN');
    expect(s.current).toBe(1);
  });
  it('3.4 out-of-turn and wrong-stage actions are refused', () => {
    const s = table();
    expect(bad(s, 1, { type: 'draw' })).toMatch(/Not your turn/);
    expect(bad(s, 0, { type: 'replace', slot: 0 })).toMatch(/Draw a card first/);
    expect(bad(s, 0, { type: 'discardHeld' })).toMatch(/Draw a card first/);
    expect(bad(s, 0, { type: 'jump', slot: 0 })).toMatch(/right after a card is played/);
    expect(bad(s, 'system', { type: 'draw' })).toBeTruthy();
    const h = ok(s, 0, { type: 'draw' }).state;
    expect(bad(h, 0, { type: 'replace', slot: 9 })).toMatch(/Choose one of your cards/);
    expect(bad(h, 0, { type: 'callCount' })).toMatch(/start of your turn/);
  });
});

describe('4. powers', () => {
  it('4.1 a 6 or 7 played from the deck lets you peek at one of your own cards, privately; it is optional', () => {
    for (const rank of ['6', '7'] as const) {
      let s = ok(table({ deck: [c(rank)] }), 0, { type: 'draw' }).state;
      s = ok(s, 0, { type: 'discardHeld' }).state;
      expect(s.stage).toBe('power');
      expect(viewFor(s, 0).legal.skipPower).toBe(true);
      const r = ok(s, 0, { type: 'usePower', slot: 0 });
      const res = r.events.find(e => e.event.type === 'peekResult')!;
      expect(res.to).toBe(0);
      expect((res.event as { card: { rank: string } }).card.rank).toBe('2');
      expect(r.state.phase).toBe('JUMP');
      const skip = ok(s, 0, { type: 'skipPower' });
      expect(skip.state.phase).toBe('JUMP');
    }
  });
  it('4.2 an 8 or 9 forces a blind swap of any two cards on the table, which nobody sees', () => {
    for (const rank of ['8', '9'] as const) {
      let s = ok(table({ deck: [c(rank)] }), 0, { type: 'draw' }).state;
      s = ok(s, 0, { type: 'discardHeld' }).state;
      expect(s.pendingPower!.power).toBe('swap');
      expect(bad(s, 0, { type: 'skipPower' })).toMatch(/not optional/);
      expect(viewFor(s, 0).legal.skipPower).toBe(false);
      // two opponents' cards
      const before = [s.hands[1][2]!.id, s.hands[2][0]!.id];
      const r = ok(s, 0, { type: 'usePower', a: { seat: 1, slot: 2 }, b: { seat: 2, slot: 0 } });
      expect([r.state.hands[1][2]!.id, r.state.hands[2][0]!.id]).toEqual([before[1], before[0]]);
      for (const e of r.events) if (e.event.type === 'swapped' || e.event.type === 'powerUsed') expect(JSON.stringify(e.event)).not.toMatch(/"rank"/);
      // two of my own cards also count
      const own = ok(s, 0, { type: 'usePower', a: { seat: 0, slot: 0 }, b: { seat: 0, slot: 3 } });
      expect(own.state.hands[0][0]!.rank).toBe('5');
      expect(bad(s, 0, { type: 'usePower', a: { seat: 1, slot: 0 }, b: { seat: 1, slot: 0 } })).toMatch(/different/);
      expect(bad(s, 0, { type: 'usePower', slot: 0 })).toMatch(/two cards/);
    }
  });
  it('powers only trigger for a drawn card played straight onto the pile (not when replaced)', () => {
    let s = table({ hands: [[c('8'), c('3'), c('4'), c('5')], [c('2'), c('3'), c('4'), c('5')], [c('2'), c('3'), c('4'), c('5')]], deck: [c('7')] });
    s = ok(s, 0, { type: 'draw' }).state;
    expect(ok(s, 0, { type: 'replace', slot: 0 }).state.pendingPower).toBeNull();
  });
  it('4.3 the caller\'s hand cannot be swapped', () => {
    let s = table({ deck: [c('8'), c('K')], current: 1 });
    s = ok(s, 1, { type: 'callCount' }).state; // seat 1 calls; seat 2 next
    s = ok(ok(s, 2, { type: 'draw' }).state, 2, { type: 'discardHeld' }).state; // K: no power
    s = passAll(s).state;
    s = ok(ok(s, 0, { type: 'draw' }).state, 0, { type: 'discardHeld' }).state; // 8
    expect(bad(s, 0, { type: 'usePower', a: { seat: 1, slot: 0 }, b: { seat: 2, slot: 0 } })).toMatch(/locked/);
    ok(s, 0, { type: 'usePower', a: { seat: 0, slot: 0 }, b: { seat: 2, slot: 0 } });
  });
  it('timeout plays the drawn card without its power, or skips a pending power', () => {
    let s = ok(table({ deck: [c('9')] }), 0, { type: 'draw' }).state;
    const t = ok(s, 'system', { type: 'timeout' });
    expect(t.state.pendingPower).toBeNull();
    expect(t.state.phase).toBe('JUMP');
    s = ok(s, 0, { type: 'discardHeld' }).state;
    expect(ok(s, 'system', { type: 'timeout' }).state.phase).toBe('JUMP');
  });
});

describe('5. jumping', () => {
  const jumpTable = () => {
    const s = table({
      hands: [[c('2'), c('K', 'acorn'), c('4'), c('5')], [c('K', 'berry'), c('3'), c('4'), c('5')], [c('2'), c('3'), c('4'), c('K', 'toadstool')]],
      deck: [c('A'), c('A'), c('A'), c('K', 'leaf')],
    });
    return ok(ok(s, 0, { type: 'draw' }).state, 0, { type: 'discardHeld' }).state; // K on the pile, window open
  };
  it('5.1 any player, including the one who just played, can jump with the same rank (suit ignored)', () => {
    for (const [seat, slot] of [[0, 1], [1, 0], [2, 3]] as const) {
      const s = jumpTable();
      const r = ok(s, seat, { type: 'jump', slot });
      expect(r.state.hands[seat][slot]).toBeNull();
      expect(r.state.discard.at(-1)!.suit).not.toBe('leaf');
      expect(r.state.phase).toBe('TURN');
      expect(r.state.current).toBe(1);
    }
  });
  it('5.2 only one jump per card: a later attempt is refused without penalty', () => {
    let s = jumpTable();
    s = ok(s, 1, { type: 'jump', slot: 0 }).state;
    expect(bad(s, 2, { type: 'jump', slot: 3 })).toBeTruthy();
    expect(s.hands[2].filter(Boolean)).toHaveLength(4);
  });
  it('5.3 foul: the card is shown to all, goes back, and the jumper takes a blind penalty card; the window stays open', () => {
    const s = jumpTable();
    const deckBefore = s.deck.length;
    const r = ok(s, 2, { type: 'jump', slot: 0 }); // a 2, not a K
    const foul = r.events.find(e => e.event.type === 'jumpFoul')!;
    expect(foul.to).toBe('all');
    expect((foul.event as { card: { rank: string } }).card.rank).toBe('2');
    expect(r.state.hands[2][0]!.rank).toBe('2');
    expect(r.state.hands[2]).toHaveLength(5);
    expect(r.state.hands[2][4]).toBeTruthy();
    expect(r.state.deck.length).toBe(deckBefore - 1);
    expect(r.events.some(e => JSON.stringify(e.event).includes('"slot":4,"card"'))).toBe(false); // penalty never shown
    expect(r.state.phase).toBe('JUMP');
    // someone else can still jump
    expect(ok(r.state, 1, { type: 'jump', slot: 0 }).state.hands[1][0]).toBeNull();
  });
  it('5.4 the window closes when everyone passes, or when the table closes it', () => {
    const s = jumpTable();
    expect(passAll(s).state.phase).toBe('TURN');
    expect(ok(s, 'system', { type: 'closeJump' }).state.current).toBe(1);
    expect(bad(s, 0, { type: 'closeJump' })).toBeTruthy();
    const p = ok(s, 0, { type: 'pass' }).state;
    expect(bad(p, 0, { type: 'pass' })).toMatch(/already passed/);
  });
  it('5.5 emptying your hand by jumping wins the round at once', () => {
    let s = table({ hands: [[c('2'), c('3'), c('4'), c('5')], [null, c('K', 'berry'), null, null], [c('2'), c('3'), c('4'), c('5')]], deck: [c('A'), c('K')] });
    s = ok(ok(s, 0, { type: 'draw' }).state, 0, { type: 'discardHeld' }).state;
    const r = ok(s, 1, { type: 'jump', slot: 1 });
    expect(r.state.phase).toBe('ROUND_END');
    const res = r.state.history[0];
    expect(res.emptied).toBe(1);
    expect(res.winners).toEqual([1]);
    expect(res.points[1]).toBe(0);
    expect(res.points[0]).toBe(14);
  });
  it('5.6 grids stop growing at 12 positions; penalties then fill gaps', () => {
    let s = jumpTable();
    s.hands[2] = [...s.hands[2], ...Array.from({ length: MAX_HAND - 4 }, () => c('3'))];
    s.hands[2][5] = null;
    s.deck = [c('A'), c('A'), c('A')];
    const r = ok(s, 2, { type: 'jump', slot: 0 });
    expect(r.state.hands[2]).toHaveLength(MAX_HAND);
    expect(r.state.hands[2][5]).toBeTruthy();
  });
  it('a penalty that cannot be drawn is skipped', () => {
    let s = jumpTable();
    s.deck = [];
    s.discard = [s.discard.at(-1)!];
    const r = ok(s, 2, { type: 'jump', slot: 0 });
    expect(r.state.hands[2]).toHaveLength(4);
  });
});

describe('6. calling COUNT', () => {
  it('6.1 only at the start of your turn, once per round; it is the whole turn', () => {
    const s = table();
    const r = ok(s, 0, { type: 'callCount' });
    expect(r.state.countCaller).toBe(0);
    expect(r.state.current).toBe(1);
    expect(bad(r.state, 1, { type: 'callCount' })).toMatch(/already/);
  });
  it('6.2 everyone else gets exactly one more turn, then hands are revealed', () => {
    let s = table({ deck: Array.from({ length: 10 }, () => c('K')) });
    s = ok(s, 0, { type: 'callCount' }).state;
    for (const seat of [1, 2]) {
      expect(s.current).toBe(seat);
      s = ok(ok(s, seat, { type: 'draw' }).state, seat, { type: 'discardHeld' }).state;
      s = passAll(s).state;
    }
    expect(s.phase).toBe('ROUND_END');
    expect(viewFor(s, 1).hands[0].revealed).not.toBeNull();
  });
  it('6.3 the caller cannot jump', () => {
    let s = table({ deck: [c('A'), c('2')], hands: [[c('2'), c('3'), c('4'), c('5')], [c('2'), c('3'), c('4'), c('5')], [c('2'), c('3'), c('4'), c('5')]] });
    s = ok(s, 0, { type: 'callCount' }).state;
    s = ok(ok(s, 1, { type: 'draw' }).state, 1, { type: 'discardHeld' }).state; // a 2 on the pile
    expect(s.jump!.passed[0]).toBe(true);
    expect(bad(s, 0, { type: 'jump', slot: 0 })).toMatch(/locked/);
    expect(viewFor(s, 0).legal.jump).toBe(false);
  });
});

describe('7. scoring', () => {
  it('7.1 lowest total wins and scores 0; others score their total', () => {
    expect(scoreRound([5, 9, 12], null)).toEqual({ points: [0, 9, 12], callerFailed: false, winners: [0] });
  });
  it('7.2 ties share the win, but the caller loses a tie', () => {
    expect(scoreRound([5, 5, 12], null).winners).toEqual([0, 1]);
    const r = scoreRound([5, 5, 12], 0);
    expect(r.winners).toEqual([1]);
    expect(r.callerFailed).toBe(true);
    expect(r.points).toEqual([10, 0, 12]);
  });
  it('7.4 a caller with the lowest total scores 0; a caller who loses scores total +5', () => {
    expect(scoreRound([3, 5, 12], 0)).toEqual({ points: [0, 5, 12], callerFailed: false, winners: [0] });
    expect(scoreRound([8, 5, 12], 0)).toEqual({ points: [13, 0, 12], callerFailed: true, winners: [1] });
  });
  it('7.3 an emptied hand wins outright; others on 0 share it, except a caller', () => {
    expect(scoreRound([0, 0, 7], null, 0).winners).toEqual([0, 1]);
    expect(scoreRound([0, 0, 7], 1, 0)).toMatchObject({ winners: [0], callerFailed: true, points: [0, 5, 7] });
  });
  it('7.1 empty positions and penalty cards count; J/Q/K are 10 and Jokers 0', () => {
    let s = table({ hands: [[c('K'), c('JK'), null, c('A')], [c('Q'), c('J'), c('2'), c('3'), c('4')], [c('6'), c('6'), c('6'), c('6')]], deck: Array.from({ length: 5 }, () => c('K')) });
    s = ok(s, 0, { type: 'callCount' }).state;
    for (const seat of [1, 2]) s = passAll(ok(ok(s, seat, { type: 'draw' }).state, seat, { type: 'discardHeld' }).state).state;
    expect(s.history[0].totals).toEqual([11, 29, 24]);
    expect(s.history[0].points).toEqual([0, 29, 24]);
  });
});

describe('8. running out of cards', () => {
  it('8.1 an empty deck reshuffles the discards under the top card', () => {
    let s = table({ deck: [], discard: [c('2'), c('3'), c('4'), c('K')] });
    const r = ok(s, 0, { type: 'draw' });
    expect(r.state.discard.map(x => x.rank)).toEqual(['K']);
    expect(r.state.deck).toHaveLength(2);
    expect(totalCards(r.state)).toBe(totalCards(s));
  });
  it('8.2 nothing left to draw ends the round with no caller', () => {
    const s = table({ deck: [], discard: [c('K')] });
    const r = ok(s, 0, { type: 'draw' });
    expect(r.state.phase).toBe('ROUND_END');
    expect(r.state.history[0]).toMatchObject({ exhausted: true, caller: null });
  });
});

describe('9. match length', () => {
  const finish = (s: MatchState) => {
    s = ok(s, s.current, { type: 'callCount' }).state;
    while (s.phase === 'TURN' || s.phase === 'JUMP') {
      if (s.phase === 'JUMP') { s = passAll(s).state; continue; }
      s = ok(ok(s, s.current, { type: 'draw' }).state, s.current, { type: 'discardHeld' }).state;
    }
    return s;
  };
  it('9.2 rounds3 ends after 3 rounds with lowest cumulative score winning', () => {
    let s = rig(start(3, { mode: 'rounds3' }).state, {});
    for (let r = 1; r <= 3; r++) {
      s = finish(rig(s, { deck: Array.from({ length: 10 }, () => c('K')), current: s.current }));
      if (r < 3) { expect(s.phase).toBe('ROUND_END'); s = ok(s, 'system', { type: 'nextRound' }).state; s = rig(s, { current: s.current }); }
    }
    expect(s.phase).toBe('MATCH_COMPLETE');
    expect(s.winners!.length).toBeGreaterThan(0);
  });
  it('9.3 classic100 ends once anyone passes 100', () => {
    let s = rig(start(2, { mode: 'classic100' }).state, {});
    s.scores = [98, 10];
    s = finish(rig(s, { hands: [[c('K'), c('K'), c('K'), c('K')], [c('A'), c('A'), c('A'), c('A')]], deck: Array.from({ length: 10 }, () => c('K')), current: 1 }));
    expect(s.phase).toBe('MATCH_COMPLETE');
    expect(s.winners).toEqual([1]);
  });
});

describe('10. variations', () => {
  it('10.1 8/9 Peek: an 8 or 9 may instead look at one opponent card, privately', () => {
    let s = ok(table({ deck: [c('9')], rules: { peek89: true } }), 0, { type: 'draw' }).state;
    const d = ok(s, 0, { type: 'discardHeld' });
    expect(d.events.find(e => e.event.type === 'discarded')!.event).toMatchObject({ power: 'swapOrSpy' });
    s = d.state;
    expect(bad(s, 0, { type: 'skipPower' })).toBeTruthy();
    const r = ok(s, 0, { type: 'usePower', target: 2, targetSlot: 3 });
    const spy = r.events.find(e => e.event.type === 'spyResult')!;
    expect(spy.to).toBe(0);
    expect(bad(s, 0, { type: 'usePower', target: 0, targetSlot: 0 })).toMatch(/opponent/);
    ok(s, 0, { type: 'usePower', a: { seat: 1, slot: 0 }, b: { seat: 2, slot: 0 } });
    // without the variation the peek is refused
    let off = ok(ok(table({ deck: [c('9')] }), 0, { type: 'draw' }).state, 0, { type: 'discardHeld' }).state;
    expect(bad(off, 0, { type: 'usePower', target: 2, targetSlot: 3 })).toMatch(/blind swap/);
    off = s;
  });
  it('10.2 Super Jump: jump with another player\'s matching card and give them one of yours', () => {
    let s = table({
      rules: { superJump: true },
      hands: [[c('2'), c('3'), c('4'), c('5')], [c('Q', 'berry'), c('3'), c('4'), c('5')], [c('2'), c('9', 'acorn'), c('4'), c('5')]],
      deck: [c('A'), c('Q')],
    });
    s = ok(ok(s, 0, { type: 'draw' }).state, 0, { type: 'discardHeld' }).state; // Q on the pile
    const give = s.hands[2][1]!.id;
    const r = ok(s, 2, { type: 'jump', target: 1, targetSlot: 0, giveSlot: 1 });
    expect(r.state.discard.at(-1)!.suit).toBe('berry');
    expect(r.state.hands[1][0]!.id).toBe(give);
    expect(r.state.hands[2][1]).toBeNull();
    // a wrong guess is a foul against the jumper
    const f = ok(s, 2, { type: 'jump', target: 1, targetSlot: 1, giveSlot: 1 });
    expect(f.state.hands[1][1]!.rank).toBe('3');
    expect(f.state.hands[2]).toHaveLength(5);
    // off by default
    const plain = ok(ok(table({ deck: [c('A'), c('Q')] }), 0, { type: 'draw' }).state, 0, { type: 'discardHeld' }).state;
    expect(bad(plain, 2, { type: 'jump', target: 1, targetSlot: 0, giveSlot: 1 })).toMatch(/Super Jump/);
  });
  it('10.3 2×3 grid: 6 cards each; the opening peek shows the bottom 3', () => {
    const { state, events } = start(2, { rules: { peek89: false, superJump: false, grid6: true } });
    for (const h of state.hands) expect(h).toHaveLength(6);
    const p = events.find(e => e.event.type === 'openingPeek')!.event as { slots: { slot: number }[] };
    expect(p.slots.map(x => x.slot)).toEqual([1, 3, 5]);
    expect(viewFor(state, 0).handSize).toBe(6);
  });
});

describe('12. hidden information', () => {
  it('a view never carries face-down values, the deck or card ids', () => {
    const s = ok(table({ deck: [c('8')] }), 0, { type: 'draw' }).state;
    for (const seat of [0, 1, 2]) {
      const v = JSON.stringify(viewFor(s, seat));
      expect(v).not.toMatch(/"id":\d/);
      expect(v).not.toMatch(/rng|"deck":/);
      expect(viewFor(s, seat).hands.every(h => h.revealed === null)).toBe(true);
    }
  });
  it('a malformed action is refused', () => {
    expect(apply(table(), 0, null as never).ok).toBe(false);
    expect(apply(table(), 0, { type: 'nope' } as never).ok).toBe(false);
  });
});
