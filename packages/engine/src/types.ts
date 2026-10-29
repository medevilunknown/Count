export type Suit = 'leaf' | 'acorn' | 'berry' | 'toadstool' | 'joker';
export type Rank = 'A' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K' | 'JK';
/** peek = look at one of your own cards (6, 7); swap = blind swap of any two cards on the table (8, 9); spy = look at an opponent's card (8, 9 with the 8/9 Peek variation). */
export type Power = 'peek' | 'swap' | 'spy';

export interface Card {
  id: number; // unique within the deck(s); never sent to clients for face-down cards
  rank: Rank;
  suit: Suit;
}
/** The public face of a card (no id). */
export interface CardFace { rank: Rank; suit: Suit; }

export type MatchMode = 'rounds3' | 'rounds5' | 'classic100';

/** Optional CABO variations, chosen by the host before the match. */
export interface HouseRules {
  /** An 8 or 9 may peek at one opponent card instead of the blind swap. */
  peek89: boolean;
  /** Jump with another player's card you know, giving them one of yours in its place. */
  superJump: boolean;
  /** Deal 6 cards each in a 2×3 grid; the bottom 3 are peeked. */
  grid6: boolean;
}
export const DEFAULT_RULES: HouseRules = { peek89: false, superJump: false, grid6: false };

export interface MatchConfig {
  mode: MatchMode;
  seed: number;
  rules?: HouseRules;
}

export interface PlayerInfo {
  id: string;
  name: string;
  character: 'scout' | 'seer' | 'guardian' | 'trickster';
  bot: boolean;
}

/**
 * Engine phases. LOBBY lives in the table host; DEALING, REVEAL and SCORING are instantaneous inside apply().
 * JUMP is the short window after a card is played on the discard pile, when anyone may jump.
 */
export type Phase = 'PRIVATE_PEEK' | 'TURN' | 'JUMP' | 'ROUND_END' | 'MATCH_COMPLETE';
/** Within TURN: before drawing, holding the drawn card, or resolving the power of the card just played. */
export type Stage = 'await_draw' | 'holding' | 'power';

/** A position on the table: one slot in one player's grid. */
export interface Pos { seat: number; slot: number }

export interface RoundResult {
  round: number;
  hands: (CardFace | null)[][];
  totals: number[];
  points: number[];
  caller: number | null;
  callerFailed: boolean;
  exhausted: boolean;
  /** The player who emptied their hand by jumping (automatic round win), if any. */
  emptied: number | null;
  winners: number[];
}

export interface MatchState {
  config: MatchConfig & { rules: HouseRules };
  players: PlayerInfo[];
  scores: number[];
  round: number;
  dealer: number;
  phase: Phase;
  stage: Stage;
  deck: Card[];
  discard: Card[];
  /** Grids grow to the right: slot i is column floor(i / 2), row i % 2 (0 = top, 1 = bottom). null = empty. */
  hands: (Card | null)[][];
  peekPending: boolean[];
  current: number;
  held: { card: Card } | null;
  /** The power of the card just played, waiting for the current player. */
  pendingPower: { power: 'peek' | 'swap'; spyAllowed: boolean } | null;
  /** Open jump window: who has passed; `opening` = jumping the first card of the discard pile. */
  jump: { opening: boolean; passed: boolean[] } | null;
  countCaller: number | null;
  finalRemaining: number[];
  rng: number;
  history: RoundResult[];
  winners: number[] | null;
  seq: number;
}

export type Action =
  | { type: 'peekDone' }
  | { type: 'draw'; source?: 'deck' }
  | { type: 'callCount' }
  | { type: 'replace'; slot: number }
  | { type: 'discardHeld' }
  | { type: 'usePower'; slot?: number; a?: Pos; b?: Pos; target?: number; targetSlot?: number }
  | { type: 'skipPower' }
  | { type: 'jump'; slot?: number; target?: number; targetSlot?: number; giveSlot?: number }
  | { type: 'pass' }
  | { type: 'closeJump' }
  | { type: 'nextRound' }
  | { type: 'timeout' };

export type Actor = number | 'system';

export type Visibility = 'all' | number;

export type GameEvent =
  | { type: 'roundStart'; round: number; dealer: number; discardTop: CardFace; handSize: number }
  | { type: 'openingPeek'; slots: { slot: number; card: CardFace }[] }
  | { type: 'peekDone'; seat: number }
  | { type: 'turnStart'; seat: number; final: boolean }
  | { type: 'drew'; seat: number; reshuffled?: boolean }
  | { type: 'drawnCard'; card: CardFace }
  | { type: 'replaced'; seat: number; slot: number; discarded: CardFace }
  | { type: 'discarded'; seat: number; card: CardFace; power: Power | 'swapOrSpy' | null }
  | { type: 'powerUsed'; seat: number; power: Power; slot?: number; a?: Pos; b?: Pos; target?: number; targetSlot?: number }
  | { type: 'powerSkipped'; seat: number }
  | { type: 'peekResult'; slot: number; card: CardFace }
  | { type: 'spyResult'; target: number; slot: number; card: CardFace }
  | { type: 'swapped'; a: Pos; b: Pos }
  | { type: 'jumpOpen'; opening: boolean; card: CardFace }
  | { type: 'jumped'; seat: number; card: CardFace; slot: number; from?: { target: number; targetSlot: number; giveSlot: number } }
  | { type: 'jumpFoul'; seat: number; card: CardFace; slot: number; target?: number; penaltySlot: number | null }
  | { type: 'passed'; seat: number }
  | { type: 'jumpClosed' }
  | { type: 'countCalled'; seat: number }
  | { type: 'timedOut'; seat: number }
  | { type: 'roundEnd'; result: RoundResult; scores: number[] }
  | { type: 'matchEnd'; winners: number[]; scores: number[] };

export interface Delivered { to: Visibility; event: GameEvent; }

export type ApplyResult =
  | { ok: true; state: MatchState; events: Delivered[] }
  | { ok: false; error: string };
