import type { GameEvent, PlayerView } from '@count/engine';
import { cardName } from '../ui/kit';

const POS4 = ['top-left', 'bottom-left', 'top-right', 'bottom-right'];
/** Grids are column-major with two rows: slot i is column floor(i/2), row i%2. */
export function slotName(i: number, handLength = 4): string {
  if (handLength <= 4 && i < 4) return POS4[i];
  return `${i % 2 ? 'bottom' : 'top'} card in column ${Math.floor(i / 2) + 1}`;
}

const POWER_WORD: Record<string, string> = { peek: 'Peek', swap: 'Blind swap', spy: 'Peek', swapOrSpy: 'Blind swap or Peek' };

/** Plain-language history line for a public event, from the viewer's perspective. Null for events not worth logging. */
export function describe(e: GameEvent, v: PlayerView): string | null {
  const who = (seat: number) => (seat === v.seat ? 'You' : v.players[seat]?.name ?? 'Someone');
  const whose = (seat: number) => (seat === v.seat ? 'your' : `${v.players[seat]?.name ?? 'their'}'s`);
  const len = (seat: number) => v.hands[seat]?.filled.length ?? 4;
  switch (e.type) {
    case 'roundStart': return `Round ${e.round} dealt.`;
    case 'drew': return `${who(e.seat)} drew a card${e.reshuffled ? ' (the discards were reshuffled into a new deck)' : ''}.`;
    case 'replaced': return `${who(e.seat)} swapped the drawn card into ${e.seat === v.seat ? 'your' : 'their'} ${slotName(e.slot, len(e.seat))} spot and played the ${cardName(e.discarded)}.`;
    case 'discarded': return `${who(e.seat)} played the ${cardName(e.card)}${e.power ? ` (${POWER_WORD[e.power]})` : ''}.`;
    case 'powerUsed':
      if (e.power === 'peek') return `${who(e.seat)} peeked at ${e.seat === v.seat ? 'your' : 'their'} ${slotName(e.slot!, len(e.seat))} card.`;
      if (e.power === 'spy') return `${who(e.seat)} peeked at ${whose(e.target!)} ${slotName(e.targetSlot!, len(e.target!))} card.`;
      return `${who(e.seat)} blind-swapped ${whose(e.a!.seat)} ${slotName(e.a!.slot, len(e.a!.seat))} card with ${whose(e.b!.seat)} ${slotName(e.b!.slot, len(e.b!.seat))} card.`;
    case 'powerSkipped': return `${who(e.seat)} skipped the power.`;
    case 'jumped':
      if (e.from) return `${who(e.seat)} super-jumped ${whose(e.from.target)} ${cardName(e.card)} and gave them a card.`;
      return `${who(e.seat)} jumped in with the ${cardName(e.card)}!`;
    case 'jumpFoul':
      return `${who(e.seat)} tried to jump with ${e.target !== undefined ? `${whose(e.target)} ` : 'the '}${cardName(e.card)}. Foul: it goes back${e.penaltySlot !== null ? ` and ${e.seat === v.seat ? 'you take' : 'they take'} a penalty card` : ''}.`;
    case 'countCalled': return `${who(e.seat)} called COUNT! Everyone else gets one more turn.`;
    case 'timedOut': return `${who(e.seat)} ran out of time.`;
    case 'roundEnd': return `Round ${e.result.round} over${e.result.exhausted ? ': the deck ran out' : e.result.emptied !== null ? `: ${who(e.result.emptied)} emptied ${e.result.emptied === v.seat ? 'your' : 'their'} hand` : ''}.`;
    case 'matchEnd': return 'Match over.';
    default: return null;
  }
}
