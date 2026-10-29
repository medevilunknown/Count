import type { Card, CardFace, Power, Rank, Suit } from './types';

export const SUITS: Exclude<Suit, 'joker'>[] = ['leaf', 'acorn', 'berry', 'toadstool'];
export const RANKS: Exclude<Rank, 'JK'>[] = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

/** CABO values: Ace 1, number cards face value, J/Q/K 10, Joker 0. Suits never matter. */
const VALUES: Record<Rank, number> = { A: 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9, '10': 10, J: 10, Q: 10, K: 10, JK: 0 };

export const valueOf = (c: CardFace | null | undefined): number => (c ? VALUES[c.rank] : 0);

/** Powers by rank, used only when a card drawn from the deck is played straight onto the discard pile. */
export function powerOf(c: CardFace): Power | null {
  switch (c.rank) {
    case '6': case '7': return 'peek';
    case '8': case '9': return 'swap';
    default: return null;
  }
}

export const face = (c: Card): CardFace => ({ rank: c.rank, suit: c.suit });

/** One 54-card deck (52 + 2 Jokers), or two for 6+ players. Card ids are unique across both. */
export function freshDeck(decks = 1): Card[] {
  const d: Card[] = [];
  let id = 0;
  for (let k = 0; k < decks; k++) {
    for (const suit of SUITS) for (const rank of RANKS) d.push({ id: id++, rank, suit });
    d.push({ id: id++, rank: 'JK', suit: 'joker' });
    d.push({ id: id++, rank: 'JK', suit: 'joker' });
  }
  return d;
}

export const decksFor = (players: number) => (players >= 6 ? 2 : 1);

/** Grid layout: slot i sits in column floor(i/2), row i%2. Bottom-row slots are the odd ones. */
export const slotRow = (slot: number) => slot % 2;
export const slotCol = (slot: number) => Math.floor(slot / 2);
export const bottomSlots = (handSize: number) => Array.from({ length: handSize / 2 }, (_, c) => c * 2 + 1);

export const cardLabel = (c: CardFace) => (c.rank === 'JK' ? 'Joker' : `${c.rank} of ${c.suit[0].toUpperCase()}${c.suit.slice(1)}`);
