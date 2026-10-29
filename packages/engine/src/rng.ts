/** mulberry32: tiny deterministic PRNG. State is a uint32 stored in MatchState.rng (server-only). */
export function next(state: number): [number, number] {
  let t = (state + 0x6d2b79f5) >>> 0;
  let r = Math.imul(t ^ (t >>> 15), 1 | t);
  r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
  return [((r ^ (r >>> 14)) >>> 0) / 4294967296, t];
}

/** Fisher–Yates with the seeded generator. Returns [shuffled copy, new rng state]. */
export function shuffle<T>(items: T[], state: number): [T[], number] {
  const a = items.slice();
  let s = state;
  for (let i = a.length - 1; i > 0; i--) {
    const [f, ns] = next(s);
    s = ns;
    const j = Math.floor(f * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return [a, s];
}
