import { face } from './cards';
import { handSizeOf, powerTargetsExist, TOTAL_ROUNDS } from './engine';
import type { CardFace, HouseRules, MatchMode, MatchState, Phase, PlayerInfo, RoundResult, Stage } from './types';

/**
 * What one player is allowed to know. Built only from MatchState + seat; contains no deck order,
 * no rng, no card ids and no face-down values. This is the ONLY game state the table sends.
 */
export interface PlayerView {
  seat: number;
  seq: number;
  mode: MatchMode;
  rules: HouseRules;
  handSize: number;
  totalRounds: number | null;
  players: Pick<PlayerInfo, 'id' | 'name' | 'character' | 'bot'>[];
  scores: number[];
  round: number;
  dealer: number;
  phase: Phase;
  stage: Stage;
  current: number;
  countCaller: number | null;
  finalTurns: boolean;
  finalRemaining: number[];
  deckCount: number;
  discardTop: CardFace | null;
  discardCount: number;
  /** Per seat, per slot: is there a card? Grids can grow past their dealt size. Face values only after the round ends. */
  hands: { filled: boolean[]; revealed: (CardFace | null)[] | null }[];
  peekPending: boolean;
  peekWaiting: number[];
  /** The drawn card: its face only for the player holding it. */
  held: { card: CardFace | null } | null;
  /** The power of the card just played, public. */
  pendingPower: { power: 'peek' | 'swap'; spyAllowed: boolean } | null;
  /** The jump window, when open. */
  jump: { opening: boolean; passed: boolean } | null;
  legal: {
    draw: boolean;
    callCount: boolean;
    replace: boolean;
    discardHeld: boolean;
    usePower: boolean;
    skipPower: boolean;
    jump: boolean;
    superJump: boolean;
    pass: boolean;
  };
  lastRound: RoundResult | null;
  history: { round: number; points: number[]; caller: number | null; callerFailed: boolean; emptied: number | null }[];
  winners: number[] | null;
}

export function viewFor(s: MatchState, seat: number): PlayerView {
  const revealed = s.phase === 'ROUND_END' || s.phase === 'MATCH_COMPLETE';
  const mine = s.current === seat && s.phase === 'TURN';
  const t = s.discard[s.discard.length - 1];
  const last = s.history[s.history.length - 1] ?? null;
  const canJump = s.phase === 'JUMP' && s.countCaller !== seat && s.hands[seat].some(Boolean);
  const pp = s.pendingPower;
  const mustResolve = mine && s.stage === 'power' && !!pp && pp.power === 'swap';
  return {
    seat,
    seq: s.seq,
    mode: s.config.mode,
    rules: { ...s.config.rules },
    handSize: handSizeOf(s),
    totalRounds: Number.isFinite(TOTAL_ROUNDS[s.config.mode]) ? TOTAL_ROUNDS[s.config.mode] : null,
    players: s.players.map(({ id, name, character, bot }) => ({ id, name, character, bot })),
    scores: s.scores.slice(),
    round: s.round,
    dealer: s.dealer,
    phase: s.phase,
    stage: s.stage,
    current: s.current,
    countCaller: s.countCaller,
    finalTurns: s.countCaller !== null,
    finalRemaining: s.finalRemaining.slice(),
    deckCount: s.deck.length,
    discardTop: t ? face(t) : null,
    discardCount: s.discard.length,
    hands: s.hands.map((h, i) => ({
      filled: h.map(Boolean),
      revealed: revealed ? (last?.hands[i] ?? h.map(c => (c ? face(c) : null))) : null,
    })),
    peekPending: s.phase === 'PRIVATE_PEEK' && s.peekPending[seat],
    peekWaiting: s.phase === 'PRIVATE_PEEK' ? s.peekPending.map((p, i) => (p ? i : -1)).filter(i => i >= 0) : [],
    held: s.held ? { card: mine ? face(s.held.card) : null } : null,
    pendingPower: pp ? { ...pp } : null,
    jump: s.phase === 'JUMP' && s.jump ? { opening: s.jump.opening, passed: s.jump.passed[seat] } : null,
    legal: {
      draw: mine && s.stage === 'await_draw',
      callCount: mine && s.stage === 'await_draw' && s.countCaller === null,
      replace: mine && s.stage === 'holding',
      discardHeld: mine && s.stage === 'holding',
      usePower: mine && s.stage === 'power' && powerTargetsExist(s, seat),
      skipPower: mine && s.stage === 'power' && !mustResolve,
      jump: canJump,
      superJump: canJump && s.config.rules.superJump,
      pass: canJump && !!s.jump && !s.jump.passed[seat],
    },
    lastRound: revealed ? last : null,
    history: s.history.map(h => ({ round: h.round, points: h.points, caller: h.caller, callerFailed: h.callerFailed, emptied: h.emptied })),
    winners: s.winners,
  };
}
