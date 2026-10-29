import { apply, createMatch } from '../src/engine';
import { DEFAULT_RULES, type Action, type Actor, type Card, type CardFace, type Delivered, type HouseRules, type MatchConfig, type MatchState, type PlayerInfo, type Rank, type Suit } from '../src/types';

export const players = (n: number): PlayerInfo[] =>
  Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}`, character: (['scout', 'seer', 'guardian', 'trickster'] as const)[i % 4], bot: false }));

export function start(n = 3, config: Partial<MatchConfig> = {}) {
  return createMatch(players(n), { mode: 'rounds3', seed: 42, ...config });
}

let nextId = 1000;
export const c = (rank: Rank, suit: Suit = 'leaf'): Card => ({ id: nextId++, rank, suit: rank === 'JK' ? 'joker' : suit });

/** Force a state into TURN with specific hands / deck / discard. deck: last element is drawn first. */
export function rig(s: MatchState, o: { hands?: (Card | null)[][]; deck?: Card[]; discard?: Card[]; current?: number; rules?: Partial<HouseRules> }): MatchState {
  const t = structuredClone(s);
  if (o.hands) t.hands = o.hands;
  if (o.deck) t.deck = o.deck;
  if (o.discard) t.discard = o.discard;
  if (o.rules) t.config.rules = { ...DEFAULT_RULES, ...o.rules };
  t.phase = 'TURN';
  t.stage = 'await_draw';
  t.peekPending = t.players.map(() => false);
  t.current = o.current ?? 0;
  t.held = null;
  t.pendingPower = null;
  t.jump = null;
  return t;
}

export function ok(s: MatchState, actor: Actor, a: Action): { state: MatchState; events: Delivered[] } {
  const r = apply(s, actor, a);
  if (!r.ok) throw new Error(`Expected ok for ${JSON.stringify(a)} by ${actor}: ${r.error}`);
  return r;
}
export function bad(s: MatchState, actor: Actor, a: Action): string {
  const r = apply(s, actor, a);
  if (r.ok) throw new Error(`Expected rejection for ${JSON.stringify(a)} by ${actor}`);
  return r.error;
}
/** Everyone passes the open jump window. */
export function passAll(s: MatchState) {
  let r = { state: s, events: [] as Delivered[] };
  for (let i = 0; i < s.players.length && r.state.phase === 'JUMP'; i++) if (!r.state.jump!.passed[i]) r = ok(r.state, i, { type: 'pass' });
  return r;
}

export const totalCards = (s: MatchState) =>
  s.deck.length + s.discard.length + s.hands.flat().filter(Boolean).length + (s.held ? 1 : 0);

export const faces = (cs: (Card | null)[]): (CardFace | null)[] => cs.map(x => (x ? { rank: x.rank, suit: x.suit } : null));
export const types = (evs: Delivered[]) => evs.map(e => e.event.type);
