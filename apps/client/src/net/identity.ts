import type { Character, JoinOptions } from '@count/engine';

/** Device-bound guest identity + local preferences. */
export interface Me { id: string; secret: string; name: string; character: Character }

const KEY = 'count.me';
const rand = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, '0')).join('');

export function loadMe(): Me {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) { const m = JSON.parse(raw); if (m?.id && m?.secret) return m; }
  } catch { /* storage unavailable */ }
  const me: Me = { id: `p-${rand(12)}`, secret: rand(24), name: '', character: 'scout' };
  saveMe(me);
  return me;
}
export function saveMe(me: Me) { try { localStorage.setItem(KEY, JSON.stringify(me)); } catch { /* ignore */ } }
export const joinOptions = (me: Me): JoinOptions => ({ playerId: me.id, secret: me.secret, name: me.name || 'Mouse', character: me.character });

/** Muting is per device and is deliberately local: the server still delivers
 * messages so a player can unmute or report them later. */
const MUTE_KEY = 'count.muted';
export function loadMuted(): string[] {
  try { const raw = JSON.parse(localStorage.getItem(MUTE_KEY) ?? '[]'); return Array.isArray(raw) ? raw.filter(x => typeof x === 'string').slice(-100) : []; }
  catch { return []; }
}
export function saveMuted(ids: string[]) { try { localStorage.setItem(MUTE_KEY, JSON.stringify([...new Set(ids)].slice(-100))); } catch { /* ignore */ } }

/** Server location: VITE_SERVER_URL at build time, else the page's own host (the server can serve the client). */
export function serverHttp(): string {
  const env = import.meta.env.VITE_SERVER_URL as string | undefined;
  if (env) return env.replace(/\/$/, '');
  if (location.protocol === 'http:' || location.protocol === 'https:') return `${location.protocol}//${location.host}`;
  return 'http://localhost:2567';
}
export const serverWs = () => serverHttp().replace(/^http/, 'ws');

export interface Settings { sound: boolean; haptics: boolean; reducedMotion: boolean; back: 'sage' | 'bark' | 'dusk'; largeText: boolean }
const SKEY = 'count.settings';
export function loadSettings(): Settings {
  const d: Settings = { sound: true, haptics: true, reducedMotion: matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false, back: 'sage', largeText: false };
  try { return { ...d, ...JSON.parse(localStorage.getItem(SKEY) ?? '{}') }; } catch { return d; }
}
export function saveSettings(s: Settings) { try { localStorage.setItem(SKEY, JSON.stringify(s)); } catch { /* ignore */ } }

export interface LocalStats { games: number; wins: number; rounds: number; countCalls: number; countSuccess: number; bestRound: number | null }
const TKEY = 'count.stats';
export function loadStats(): LocalStats {
  try { return { games: 0, wins: 0, rounds: 0, countCalls: 0, countSuccess: 0, bestRound: null, ...JSON.parse(localStorage.getItem(TKEY) ?? '{}') }; }
  catch { return { games: 0, wins: 0, rounds: 0, countCalls: 0, countSuccess: 0, bestRound: null }; }
}
export function saveStats(s: LocalStats) { try { localStorage.setItem(TKEY, JSON.stringify(s)); } catch { /* ignore */ } }
