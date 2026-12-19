import { pageRoom } from './roomlink';
import { serverHttp } from './identity';
import { supabaseConfigured } from './supa';

/**
 * Which online transport this copy of COUNT can use:
 * - 'server': the COUNT game server is reachable (installed app, self-hosted web build)
 * - 'room':   this page runs inside claude.ai, so tables are hosted by a player's page over the page room
 * - 'supabase': no game server, outside claude.ai: tables are hosted by a player's device over Supabase Realtime
 * - 'none':   offline; Practice still works
 */
export type OnlineMode = 'server' | 'room' | 'supabase' | 'none';

let cached: Promise<OnlineMode> | null = null;
export function detectOnline(): Promise<OnlineMode> {
  if (import.meta.env.VITE_CF === '1') return Promise.resolve('server');
  cached ??= (async () => {
    if (import.meta.env.VITE_SERVER_URL || !window.claude) {
      try {
        const ctl = new AbortController();
        const t = setTimeout(() => ctl.abort(), 2500);
        const r = await fetch(`${serverHttp()}/health`, { signal: ctl.signal });
        clearTimeout(t);
        if (r.ok && (await r.json())?.ok) return 'server';
      } catch { /* offline or no server */ }
    }
    if (window.claude && (await pageRoom())) return 'room';
    if (supabaseConfigured() && navigator.onLine !== false) return 'supabase';
    return 'none';
  })();
  return cached;
}
