import { bottomSlots, decksFor, face, freshDeck, powerOf, valueOf } from './cards';
import { shuffle } from './rng';
import { DEFAULT_RULES, type Action, type Actor, type ApplyResult, type Card, type Delivered, type HouseRules, type MatchConfig, type MatchState, type PlayerInfo, type Pos, type RoundResult } from './types';

export const TOTAL_ROUNDS = { rounds3: 3, rounds5: 5, classic100: Infinity } as const;
export const COUNT_PENALTY = 5;
export const CLASSIC_LIMIT = 100;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;
/** A grid never grows past this many slots; further penalty cards fill gaps, or are skipped if there are none. */
export const MAX_HAND = 12;

const fail = (error: string): ApplyResult => ({ ok: false, error });

/** Start a match: deals round 1. players.length must be 2–8. */
export function createMatch(players: PlayerInfo[], config: MatchConfig): { state: MatchState; events: Delivered[] } {
  if (players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) throw new Error(`COUNT needs ${MIN_PLAYERS}–${MAX_PLAYERS} players`);
  const rules: HouseRules = { ...DEFAULT_RULES, ...(config.rules ?? {}) };
  const base: MatchState = {
    config: { ...config, rules },
    players: players.map(p => ({ ...p })),
    scores: players.map(() => 0),
    round: 0,
    dealer: players.length - 1, // first deal rotates to seat 0, so seat 1 starts round 1
    phase: 'PRIVATE_PEEK',
    stage: 'await_draw',
    deck: [],
    discard: [],
    hands: [],
    peekPending: [],
    current: 0,
    held: null,
    pendingPower: null,
    jump: null,
    countCaller: null,
    finalRemaining: [],
    rng: config.seed >>> 0,
    history: [],
    winners: null,
    seq: 0,
  };
  const events: Delivered[] = [];
  deal(base, events);
  return { state: base, events };
}

export const handSizeOf = (s: Pick<MatchState, 'config'>) => (s.config.rules.grid6 ? 6 : 4);

function deal(s: MatchState, events: Delivered[]) {
  const n = s.players.length;
  const size = handSizeOf(s);
  s.round += 1;
  s.dealer = (s.dealer + 1) % n;
  const [deck, rng] = shuffle(freshDeck(decksFor(n)), s.rng);
  s.rng = rng;
  s.hands = s.players.map(() => Array.from({ length: size }, () => null));
  for (let slot = 0; slot < size; slot++) for (let p = 0; p < n; p++) s.hands[(s.dealer + 1 + p) % n][slot] = deck.pop()!;
  s.discard = [deck.pop()!];
  s.deck = deck;
  s.phase = 'PRIVATE_PEEK';
  s.stage = 'await_draw';
  s.held = null;
  s.pendingPower = null;
  s.jump = null;
  s.countCaller = null;
  s.finalRemaining = [];
  s.current = (s.dealer + 1) % n;
  s.peekPending = s.players.map(() => true);
  events.push({ to: 'all', event: { type: 'roundStart', round: s.round, dealer: s.dealer, discardTop: face(s.discard[0]), handSize: size } });
  // Each player privately sees ONLY their bottom row, once.
  const bottom = bottomSlots(size);
  for (let p = 0; p < n; p++) {
    events.push({ to: p, event: { type: 'openingPeek', slots: bottom.map(slot => ({ slot, card: face(s.hands[p][slot]!) })) } });
  }
}

const clone = (s: MatchState): MatchState => structuredClone(s);
const top = (s: MatchState): Card | null => s.discard[s.discard.length - 1] ?? null;
const validSeat = (s: MatchState, x: unknown): x is number => Number.isInteger(x) && (x as number) >= 0 && (x as number) < s.players.length;
const filled = (s: MatchState, seat: number, slot: unknown): slot is number =>
  Number.isInteger(slot) && (slot as number) >= 0 && (slot as number) < s.hands[seat].length && !!s.hands[seat][slot as number];
const locked = (s: MatchState, seat: number) => s.countCaller === seat;
const validPos = (s: MatchState, p: unknown): p is Pos =>
  !!p && typeof p === 'object' && validSeat(s, (p as Pos).seat) && filled(s, (p as Pos).seat, (p as Pos).slot);

/** Single entry point. Pure: never mutates the input state. */
export function apply(state: MatchState, actor: Actor, action: Action): ApplyResult {
  if (!action || typeof action !== 'object' || typeof (action as Action).type !== 'string') return fail('Malformed action');
  const s = clone(state);
  const events: Delivered[] = [];
  const r = reduce(s, actor, action, events);
  if (r) return fail(r);
  s.seq += 1;
  return { ok: true, state: s, events };
}

function reduce(s: MatchState, actor: Actor, a: Action, ev: Delivered[]): string | null {
  if (s.phase === 'MATCH_COMPLETE') return 'The match is over';

  if (a.type === 'nextRound') {
    if (actor !== 'system') return 'Only the table starts rounds';
    if (s.phase !== 'ROUND_END') return 'The round is not over';
    deal(s, ev);
    return null;
  }

  if (a.type === 'peekDone') {
    if (s.phase !== 'PRIVATE_PEEK') return 'Not in the opening peek';
    const seats = actor === 'system' ? s.players.map((_, i) => i) : [actor];
    let any = false;
    for (const seat of seats) {
      if (!validSeat(s, seat)) return 'Unknown seat';
      if (s.peekPending[seat]) { s.peekPending[seat] = false; any = true; ev.push({ to: 'all', event: { type: 'peekDone', seat } }); }
    }
    if (!any) return 'Opening peek already finished';
    // Everyone has looked: anyone may jump the first card of the discard pile.
    if (s.peekPending.every(p => !p)) openJump(s, ev, true);
    return null;
  }

  if (s.phase === 'JUMP') return reduceJump(s, actor, a, ev);
  if (s.phase !== 'TURN') return 'Not your turn';

  if (a.type === 'timeout') {
    if (actor !== 'system') return 'Only the table can time out a turn';
    const seat = s.current;
    ev.push({ to: 'all', event: { type: 'timedOut', seat } });
    if (s.stage === 'power') return skipPower(s, seat, ev);
    if (s.stage === 'await_draw') {
      const err = drawFromDeck(s, seat, ev);
      if (err) return err;
      if (s.phase !== 'TURN') return null; // round ended through exhaustion
    }
    return discardHeld(s, seat, ev, false);
  }

  if (actor === 'system') return 'The table cannot take player actions';
  if (!validSeat(s, actor)) return 'Unknown seat';
  if (a.type === 'jump' || a.type === 'pass') return 'You can only jump right after a card is played';
  if (actor !== s.current) return 'Not your turn';
  const seat = actor;

  switch (a.type) {
    case 'callCount': {
      if (s.stage !== 'await_draw') return 'COUNT can only be called at the start of your turn';
      if (s.countCaller !== null) return 'COUNT has already been called';
      s.countCaller = seat;
      const n = s.players.length;
      s.finalRemaining = Array.from({ length: n - 1 }, (_, i) => (seat + 1 + i) % n);
      ev.push({ to: 'all', event: { type: 'countCalled', seat } });
      nextTurn(s, ev);
      return null;
    }
    case 'draw': {
      if (s.stage !== 'await_draw') return 'You already drew this turn';
      if (a.source !== undefined && a.source !== 'deck') return 'You can only draw from the deck';
      return drawFromDeck(s, seat, ev);
    }
    case 'replace': {
      if (s.stage !== 'holding') return 'Draw a card first';
      if (!filled(s, seat, a.slot)) return 'Choose one of your cards to replace';
      const old = s.hands[seat][a.slot]!;
      s.hands[seat][a.slot] = s.held!.card;
      s.held = null;
      s.discard.push(old);
      ev.push({ to: 'all', event: { type: 'replaced', seat, slot: a.slot, discarded: face(old) } });
      openJump(s, ev, false);
      return null;
    }
    case 'discardHeld': {
      if (s.stage !== 'holding') return 'Draw a card first';
      return discardHeld(s, seat, ev, true);
    }
    case 'usePower': {
      if (s.stage !== 'power' || !s.pendingPower) return 'There is no power to use';
      return usePower(s, seat, a, ev);
    }
    case 'skipPower': {
      if (s.stage !== 'power' || !s.pendingPower) return 'There is no power to skip';
      if (s.pendingPower.power === 'swap' && swapPossible(s) && !s.pendingPower.spyAllowed) return 'The 8 and 9 blind swap is not optional';
      if (s.pendingPower.power === 'swap' && s.pendingPower.spyAllowed && (swapPossible(s) || spyPossible(s, seat))) return 'Choose a blind swap or a peek at an opponent\'s card';
      return skipPower(s, seat, ev);
    }
    default:
      return 'Unknown action';
  }
}

// ------------------------------------------------------------------ drawing & playing

function reshuffleIfEmpty(s: MatchState): boolean | null {
  if (s.deck.length > 0) return false;
  if (s.discard.length <= 1) return null;
  const keep = s.discard.pop()!;
  const [d, rng] = shuffle(s.discard, s.rng);
  s.rng = rng;
  s.deck = d;
  s.discard = [keep];
  return true;
}

function drawFromDeck(s: MatchState, seat: number, ev: Delivered[]): string | null {
  const reshuffled = reshuffleIfEmpty(s);
  if (reshuffled === null) { endRound(s, ev, { exhausted: true }); return null; } // nothing left anywhere
  const card = s.deck.pop()!;
  s.held = { card };
  s.stage = 'holding';
  ev.push({ to: 'all', event: { type: 'drew', seat, reshuffled } });
  ev.push({ to: seat, event: { type: 'drawnCard', card: face(card) } });
  return null;
}

/** Play the drawn card face-up. A 6/7/8/9 drawn from the deck and played this way triggers its power. */
function discardHeld(s: MatchState, seat: number, ev: Delivered[], withPower: boolean): string | null {
  const card = s.held!.card;
  s.held = null;
  s.discard.push(card);
  const p = withPower ? powerOf(card) : null;
  const usable = p === 'peek' ? s.hands[seat].some(Boolean) : p === 'swap' ? swapPossible(s) || (s.config.rules.peek89 && spyPossible(s, seat)) : false;
  ev.push({ to: 'all', event: { type: 'discarded', seat, card: face(card), power: usable ? (p === 'swap' && s.config.rules.peek89 ? 'swapOrSpy' : p) : null } });
  if (p && usable) {
    s.stage = 'power';
    s.pendingPower = { power: p === 'peek' ? 'peek' : 'swap', spyAllowed: p === 'swap' && s.config.rules.peek89 };
    return null;
  }
  openJump(s, ev, false);
  return null;
}

function skipPower(s: MatchState, seat: number, ev: Delivered[]): string | null {
  s.pendingPower = null;
  ev.push({ to: 'all', event: { type: 'powerSkipped', seat } });
  openJump(s, ev, false);
  return null;
}

// ------------------------------------------------------------------ powers

/** Two different, unlocked, non-empty positions exist anywhere on the table. */
function swapPossible(s: MatchState): boolean {
  let n = 0;
  s.hands.forEach((h, seat) => { if (!locked(s, seat)) n += h.filter(Boolean).length; });
  return n >= 2;
}
const spyPossible = (s: MatchState, seat: number) => s.hands.some((h, i) => i !== seat && h.some(Boolean));

function usePower(s: MatchState, seat: number, a: Extract<Action, { type: 'usePower' }>, ev: Delivered[]): string | null {
  const pending = s.pendingPower!;
  if (pending.power === 'peek') {
    if (!filled(s, seat, a.slot)) return 'Choose one of your cards to peek at';
    ev.push({ to: 'all', event: { type: 'powerUsed', seat, power: 'peek', slot: a.slot } });
    ev.push({ to: seat, event: { type: 'peekResult', slot: a.slot, card: face(s.hands[seat][a.slot]!) } });
  } else if (a.target !== undefined || a.targetSlot !== undefined) {
    if (!pending.spyAllowed) return 'An 8 or 9 makes a blind swap';
    if (!validSeat(s, a.target) || a.target === seat) return 'Choose an opponent';
    if (!filled(s, a.target, a.targetSlot)) return 'Choose one of their cards';
    ev.push({ to: 'all', event: { type: 'powerUsed', seat, power: 'spy', target: a.target, targetSlot: a.targetSlot } });
    ev.push({ to: seat, event: { type: 'spyResult', target: a.target, slot: a.targetSlot, card: face(s.hands[a.target][a.targetSlot]!) } });
  } else {
    if (!validPos(s, a.a) || !validPos(s, a.b)) return 'Choose two cards on the table';
    if (a.a.seat === a.b.seat && a.a.slot === a.b.slot) return 'Choose two different cards';
    if (locked(s, a.a.seat) || locked(s, a.b.seat)) return 'The COUNT caller\'s hand is locked';
    const ca = s.hands[a.a.seat][a.a.slot];
    s.hands[a.a.seat][a.a.slot] = s.hands[a.b.seat][a.b.slot];
    s.hands[a.b.seat][a.b.slot] = ca;
    const pa = { seat: a.a.seat, slot: a.a.slot }, pb = { seat: a.b.seat, slot: a.b.slot };
    ev.push({ to: 'all', event: { type: 'powerUsed', seat, power: 'swap', a: pa, b: pb } });
    ev.push({ to: 'all', event: { type: 'swapped', a: pa, b: pb } });
  }
  s.pendingPower = null;
  openJump(s, ev, false);
  return null;
}

/** Can the current player resolve the pending power in at least one way? */
export function powerTargetsExist(s: MatchState, seat: number): boolean {
  const p = s.pendingPower;
  if (!p) return false;
  if (p.power === 'peek') return s.hands[seat].some(Boolean);
  return swapPossible(s) || (p.spyAllowed && spyPossible(s, seat));
}

// ------------------------------------------------------------------ jumping

function openJump(s: MatchState, ev: Delivered[], opening: boolean) {
  s.stage = 'await_draw';
  s.phase = 'JUMP';
  // The caller's hand is fixed, so they can't jump; they count as passed.
  s.jump = { opening, passed: s.players.map((_, i) => locked(s, i)) };
  ev.push({ to: 'all', event: { type: 'jumpOpen', opening, card: face(top(s)!) } });
  if (s.jump.passed.every(Boolean)) closeJump(s, ev, null);
}

function closeJump(s: MatchState, ev: Delivered[], jumper: number | null) {
  const opening = s.jump?.opening ?? false;
  s.jump = null;
  s.phase = 'TURN';
  ev.push({ to: 'all', event: { type: 'jumpClosed' } });
  if (opening) {
    // If someone jumps the very first card, the player after them begins.
    if (jumper !== null) s.current = (jumper + 1) % s.players.length;
    ev.push({ to: 'all', event: { type: 'turnStart', seat: s.current, final: false } });
    return;
  }
  nextTurn(s, ev);
}

function reduceJump(s: MatchState, actor: Actor, a: Action, ev: Delivered[]): string | null {
  if (a.type === 'closeJump' || a.type === 'timeout') {
    if (actor !== 'system') return 'Only the table closes the jump window';
    closeJump(s, ev, null);
    return null;
  }
  if (actor === 'system') return 'The table cannot jump';
  if (!validSeat(s, actor)) return 'Unknown seat';
  const seat = actor;
  const j = s.jump!;
  if (a.type === 'pass') {
    if (j.passed[seat]) return 'You already passed';
    j.passed[seat] = true;
    ev.push({ to: 'all', event: { type: 'passed', seat } });
    if (j.passed.every(Boolean)) closeJump(s, ev, null);
    return null;
  }
  if (a.type !== 'jump') return s.current === seat ? 'Wait for the jump window to close' : 'Not your turn';
  if (locked(s, seat)) return 'You called COUNT, so your hand is locked';

  const target = top(s)!;
  const isSuper = a.target !== undefined && a.target !== seat;
  if (isSuper) {
    if (!s.config.rules.superJump) return 'Super Jump is not on at this table';
    if (!validSeat(s, a.target)) return 'Choose a player';
    if (locked(s, a.target)) return 'The COUNT caller\'s hand is locked';
    if (!filled(s, a.target, a.targetSlot)) return 'Choose one of their cards';
    if (!filled(s, seat, a.giveSlot)) return 'Choose one of your cards to give them';
    const theirs = s.hands[a.target][a.targetSlot]!;
    if (theirs.rank !== target.rank) return foul(s, seat, theirs, a.targetSlot, ev, a.target);
    s.discard.push(theirs);
    s.hands[a.target][a.targetSlot] = s.hands[seat][a.giveSlot];
    s.hands[seat][a.giveSlot] = null;
    ev.push({ to: 'all', event: { type: 'jumped', seat, card: face(theirs), slot: a.giveSlot, from: { target: a.target, targetSlot: a.targetSlot, giveSlot: a.giveSlot } } });
  } else {
    const slot = a.slot ?? a.targetSlot;
    if (!filled(s, seat, slot)) return 'Choose one of your cards';
    const mine = s.hands[seat][slot]!;
    if (mine.rank !== target.rank) return foul(s, seat, mine, slot, ev);
    s.discard.push(mine);
    s.hands[seat][slot] = null;
    ev.push({ to: 'all', event: { type: 'jumped', seat, card: face(mine), slot } });
  }
  // Emptying your hand by jumping wins the round outright.
  if (!s.hands[seat].some(Boolean)) {
    s.jump = null;
    endRound(s, ev, { emptied: seat });
    return null;
  }
  closeJump(s, ev, seat); // one successful jump per played card
  return null;
}

/** Wrong card: everyone sees it, it goes back, and the jumper takes a blind penalty card. The window stays open. */
function foul(s: MatchState, seat: number, card: Card, slot: number, ev: Delivered[], target?: number): null {
  let penaltySlot: number | null = null;
  if (reshuffleIfEmpty(s) !== null && s.deck.length) {
    const hand = s.hands[seat];
    if (hand.length < MAX_HAND) { hand.push(null); penaltySlot = hand.length - 1; }
    else { const gap = hand.findIndex(c => !c); penaltySlot = gap >= 0 ? gap : null; }
    if (penaltySlot !== null) hand[penaltySlot] = s.deck.pop()!;
  }
  // The jumper also counts as passed on this card.
  s.jump!.passed[seat] = true;
  ev.push({ to: 'all', event: { type: 'jumpFoul', seat, card: face(card), slot, target, penaltySlot } });
  if (s.jump!.passed.every(Boolean)) closeJump(s, ev, null);
  return null;
}

// ------------------------------------------------------------------ turns & scoring

function nextTurn(s: MatchState, ev: Delivered[]) {
  s.phase = 'TURN';
  s.stage = 'await_draw';
  s.held = null;
  s.pendingPower = null;
  if (s.countCaller !== null) {
    const nxt = s.finalRemaining.shift();
    if (nxt === undefined) return endRound(s, ev, {});
    s.current = nxt;
    ev.push({ to: 'all', event: { type: 'turnStart', seat: s.current, final: true } });
    return;
  }
  s.current = (s.current + 1) % s.players.length;
  ev.push({ to: 'all', event: { type: 'turnStart', seat: s.current, final: false } });
}

/**
 * Round scoring. The lowest total wins the round and scores 0; ties share it, except that a COUNT caller
 * loses any tie. A caller who doesn't win scores their total +5. Everyone else scores their total.
 * A player who emptied their hand by jumping wins outright.
 */
export function scoreRound(totals: number[], caller: number | null, emptied: number | null = null): { points: number[]; callerFailed: boolean; winners: number[] } {
  let winners: number[];
  if (emptied !== null) winners = totals.map((t, i) => (i === emptied || (t === 0 && i !== caller) ? i : -1)).filter(i => i >= 0);
  else {
    const low = Math.min(...totals);
    winners = totals.map((t, i) => (t === low ? i : -1)).filter(i => i >= 0);
    if (caller !== null && winners.includes(caller) && winners.length > 1) winners = winners.filter(i => i !== caller);
  }
  const callerFailed = caller !== null && !winners.includes(caller);
  const points = totals.map((t, i) => (winners.includes(i) ? 0 : t + (callerFailed && i === caller ? COUNT_PENALTY : 0)));
  return { points, callerFailed, winners };
}

function endRound(s: MatchState, ev: Delivered[], o: { exhausted?: boolean; emptied?: number }) {
  const totals = s.hands.map(h => h.reduce((sum, c) => sum + valueOf(c), 0));
  const caller = o.exhausted ? null : s.countCaller;
  const emptied = o.emptied ?? null;
  const { points, callerFailed, winners } = scoreRound(totals, caller, emptied);
  s.scores = s.scores.map((v, i) => v + points[i]);
  const result: RoundResult = {
    round: s.round,
    hands: s.hands.map(h => h.map(c => (c ? face(c) : null))),
    totals, points, caller, callerFailed, exhausted: !!o.exhausted, emptied, winners,
  };
  s.history.push(result);
  s.held = null;
  s.pendingPower = null;
  s.jump = null;
  s.stage = 'await_draw';
  ev.push({ to: 'all', event: { type: 'roundEnd', result, scores: s.scores.slice() } });
  const total = TOTAL_ROUNDS[s.config.mode];
  const over = s.config.mode === 'classic100' ? s.scores.some(v => v > CLASSIC_LIMIT) : s.round >= total;
  if (over) {
    const low = Math.min(...s.scores);
    s.winners = s.scores.map((v, i) => (v === low ? i : -1)).filter(i => i >= 0);
    s.phase = 'MATCH_COMPLETE';
    ev.push({ to: 'all', event: { type: 'matchEnd', winners: s.winners, scores: s.scores.slice() } });
  } else {
    s.phase = 'ROUND_END';
  }
}

export { top as discardTop };
