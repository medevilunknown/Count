import { valueOf } from './cards';
import type { Action, CardFace, GameEvent, Pos } from './types';
import type { PlayerView } from './view';

type Known = CardFace | null | undefined; // undefined = unknown, null = empty
const UNKNOWN_VALUE = 6.5;

/**
 * A bot that plays fairly: it only ever sees its PlayerView and the events delivered to its seat,
 * exactly like a human client. It remembers what it has been shown, and follows blind swaps.
 */
export class BotBrain {
  private hands = new Map<number, Known[]>();
  private heldCard: CardFace | null = null;
  private turnsThisRound = 0;
  private handSize = 4;
  constructor(public seat: number, private skill: 'easy' | 'normal' = 'normal', private rand: () => number = Math.random) {}

  private hand(seat: number): Known[] {
    if (!this.hands.has(seat)) this.hands.set(seat, Array.from({ length: this.handSize }, () => undefined));
    return this.hands.get(seat)!;
  }
  private known(seat: number, slot: number): Known { return this.hand(seat)[slot]; }
  private setKnown(seat: number, slot: number, c: Known) {
    const h = this.hand(seat);
    while (h.length <= slot) h.push(undefined);
    h[slot] = c;
  }
  get own() { return this.hand(this.seat); }

  observe(e: GameEvent) {
    switch (e.type) {
      case 'roundStart': this.handSize = e.handSize; this.hands.clear(); this.heldCard = null; this.turnsThisRound = 0; break;
      case 'turnStart': if (e.seat === this.seat) this.turnsThisRound++; break;
      case 'openingPeek': for (const { slot, card } of e.slots) this.setKnown(this.seat, slot, card); break;
      case 'drawnCard': this.heldCard = e.card; break;
      case 'replaced':
        this.setKnown(e.seat, e.slot, e.seat === this.seat ? this.heldCard : undefined);
        if (e.seat === this.seat) this.heldCard = null;
        break;
      case 'discarded': if (e.seat === this.seat) this.heldCard = null; break;
      case 'peekResult': this.setKnown(this.seat, e.slot, e.card); break;
      case 'spyResult': this.setKnown(e.target, e.slot, e.card); break;
      case 'swapped': {
        const ka = this.known(e.a.seat, e.a.slot), kb = this.known(e.b.seat, e.b.slot);
        this.setKnown(e.a.seat, e.a.slot, kb);
        this.setKnown(e.b.seat, e.b.slot, ka);
        break;
      }
      case 'jumped':
        if (e.from) {
          this.setKnown(e.from.target, e.from.targetSlot, this.known(e.seat, e.from.giveSlot));
          this.setKnown(e.seat, e.from.giveSlot, null);
        } else this.setKnown(e.seat, e.slot, null);
        break;
      case 'jumpFoul':
        this.setKnown(e.target ?? e.seat, e.slot, e.card);
        if (e.penaltySlot !== null) this.setKnown(e.seat, e.penaltySlot, undefined);
        break;
    }
  }

  private mySlots(v: PlayerView) { return v.hands[this.seat].filled.map((f, i) => (f ? i : -1)).filter(i => i >= 0); }
  private valueAt(seat: number, slot: number) { const k = this.known(seat, slot); return k === undefined ? UNKNOWN_VALUE : valueOf(k); }

  private estimate(v: PlayerView): { total: number; unknown: number } {
    let total = 0, unknown = 0;
    for (const i of this.mySlots(v)) { if (this.own[i] === undefined) unknown++; total += this.valueAt(this.seat, i); }
    return { total, unknown };
  }

  /** Highest-value own slot to get rid of, preferring known high cards over unknown ones. */
  private worstSlot(v: PlayerView): { slot: number; value: number } | null {
    let best: { slot: number; value: number } | null = null;
    for (const i of this.mySlots(v)) {
      const val = this.valueAt(this.seat, i);
      if (!best || val > best.value) best = { slot: i, value: val };
    }
    return best;
  }

  decide(v: PlayerView): Action | null {
    if (v.phase === 'PRIVATE_PEEK') return v.peekPending ? { type: 'peekDone' } : null;
    if (v.phase === 'JUMP') return this.decideJump(v);
    if (v.phase !== 'TURN' || v.current !== this.seat) return null;

    if (v.stage === 'await_draw') {
      const { total, unknown } = this.estimate(v);
      // Patience runs out as the round drags on, so rounds always end.
      const callAt = (this.skill === 'easy' ? 4 : 6) + Math.max(0, this.turnsThisRound - 4) * 2;
      if (v.legal.callCount && unknown <= 1 + Math.floor(this.turnsThisRound / 6) && total <= callAt) return { type: 'callCount' };
      return { type: 'draw' };
    }

    if (v.stage === 'holding') {
      const card = v.held?.card ?? this.heldCard;
      const worst = this.worstSlot(v);
      if (!card) return { type: 'discardHeld' };
      const hv = valueOf(card);
      if (worst && hv + 1 < worst.value) return { type: 'replace', slot: worst.slot };
      return { type: 'discardHeld' };
    }

    // power stage
    const pp = v.pendingPower;
    if (!pp) return null;
    if (pp.power === 'peek') {
      const unknown = this.mySlots(v).find(i => this.own[i] === undefined);
      return unknown !== undefined ? { type: 'usePower', slot: unknown } : { type: 'skipPower' };
    }
    return this.chooseSwap(v);
  }

  private chooseSwap(v: PlayerView): Action {
    const unlocked = (seat: number) => seat !== v.countCaller;
    const positions: Pos[] = [];
    v.hands.forEach((h, seat) => { if (unlocked(seat)) h.filled.forEach((f, slot) => f && positions.push({ seat, slot })); });
    const mine = positions.filter(p => p.seat === this.seat);
    const theirs = positions.filter(p => p.seat !== this.seat);
    // Best trade: my highest card for the lowest opponent card I know about (or an unknown one).
    let bestGain = 0, bestA: Pos | null = null, bestB: Pos | null = null;
    for (const a of mine) for (const b of theirs) {
      const gain = this.valueAt(a.seat, a.slot) - this.valueAt(b.seat, b.slot);
      if (gain > bestGain + 0.01) { bestGain = gain; bestA = a; bestB = b; }
    }
    if (bestA && bestB && bestGain >= 2) return { type: 'usePower', a: bestA, b: bestB };
    if (v.pendingPower?.spyAllowed) {
      const unknown = theirs.find(p => this.known(p.seat, p.slot) === undefined) ?? v.hands.flatMap((h, seat) => (seat === this.seat ? [] : h.filled.map((f, slot) => (f ? { seat, slot } : null)).filter((x): x is Pos => !!x)))[0];
      if (unknown) return { type: 'usePower', target: unknown.seat, targetSlot: unknown.slot };
    }
    // Nothing good for me: shuffle two opponents' cards so they lose track (or my own if that's all there is).
    if (theirs.length >= 2) {
      const i = Math.floor(this.rand() * theirs.length);
      let j = Math.floor(this.rand() * (theirs.length - 1));
      if (j >= i) j++;
      return { type: 'usePower', a: theirs[i], b: theirs[j] };
    }
    if (bestA && bestB) return { type: 'usePower', a: bestA, b: bestB };
    return { type: 'usePower', a: positions[0], b: positions[1] };
  }

  private decideJump(v: PlayerView): Action | null {
    if (!v.legal.jump || !v.discardTop) return null;
    const rank = v.discardTop.rank;
    const keen = this.skill === 'normal' || this.rand() < 0.6;
    const mySlots = this.mySlots(v);
    const match = mySlots.find(i => this.own[i]?.rank === rank);
    if (keen && match !== undefined) return { type: 'jump', slot: match };
    if (keen && v.legal.superJump && mySlots.length) {
      for (let seat = 0; seat < v.players.length; seat++) {
        if (seat === this.seat || seat === v.countCaller) continue;
        const slot = v.hands[seat].filled.findIndex((f, i) => f && this.known(seat, i)?.rank === rank);
        if (slot >= 0) return { type: 'jump', target: seat, targetSlot: slot, giveSlot: this.worstSlot(v)!.slot };
      }
    }
    return v.legal.pass ? { type: 'pass' } : null;
  }
}
