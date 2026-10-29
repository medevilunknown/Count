import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { TOPIC, type LobbyRoom, type PeersChange, type RoomLike, type RoomMessage, type RoomPeer } from './roomlink';

/**
 * Online tables over Supabase Realtime, for builds hosted outside claude.ai (GitHub Pages, any static host).
 * Adapts Realtime channels (broadcast + presence) to the same room interface the claude.ai page room offers,
 * so the host/guest code, encryption and bots are shared. Channels are public, which is why every private
 * payload is end-to-end encrypted between the host and each guest.
 *
 * The publishable key is meant to ship in browsers; Realtime broadcast/presence needs no database tables.
 */
export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined) || 'https://hqcsvusiqtorgqtxtwbz.supabase.co';
export const SUPABASE_KEY = (import.meta.env.VITE_SUPABASE_KEY as string | undefined) || 'sb_publishable_6bYNYgNVPA4l_S2MZ991Yg_tq1e9CSq';
export const supabaseConfigured = () => !!SUPABASE_URL && !!SUPABASE_KEY && (import.meta.env.VITE_SUPABASE_URL as string | undefined) !== 'off';

type Factory = () => Promise<Pick<SupabaseClient, 'channel' | 'removeChannel'>>;
const realClient: Factory = async () => {
  const { createClient } = await import('@supabase/supabase-js');
  return createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false }, realtime: { params: { eventsPerSecond: 40 } } });
};

/** This page's label in every channel (like the page room's `peer`). */
const ME = `p${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;

function adapt(ch: RealtimeChannel, me: string, onLeave: () => Promise<unknown>): Promise<RoomLike> {
  const listeners = new Map<string, Set<(m: RoomMessage) => void>>();
  const peerFns = new Set<(c: PeersChange) => void>();
  const connFns = new Set<(c: boolean) => void>();
  let mine: Record<string, unknown> = {};
  let snapshot: readonly RoomPeer[] = [];
  let connected = false;

  const sender = (peer: string) => ({ peer, by: null, isMe: peer === me, sameTab: peer === me, kind: 'viewer', guest: false });
  const rebuild = () => {
    const state = ch.presenceState() as Record<string, { presence?: Record<string, unknown> }[]>;
    const peers: RoomPeer[] = Object.entries(state).map(([peer, metas]) => ({ ...sender(peer), presence: metas[metas.length - 1]?.presence ?? {}, updatedAt: Date.now() }));
    if (!peers.some(p => p.peer === me)) peers.push({ ...sender(me), presence: mine, updatedAt: Date.now() });
    snapshot = Object.freeze(peers);
    const c: PeersChange = { peers: snapshot, joined: [], left: [], updated: [] };
    peerFns.forEach(f => f(c));
  };

  ch.on('presence', { event: 'sync' }, rebuild);
  ch.on('broadcast', { event: TOPIC }, ({ payload }) => {
    const p = payload as { from?: string; data?: unknown };
    if (!p || typeof p.from !== 'string') return;
    const m: RoomMessage = { ...sender(p.from), topic: TOPIC, data: p.data };
    listeners.get(TOPIC)?.forEach(f => f(m));
  });

  return new Promise((resolve, reject) => {
    let settled = false;
    ch.subscribe((status, err) => {
      const was = connected;
      connected = status === 'SUBSCRIBED';
      if (connected !== was) connFns.forEach(f => f(connected));
      if (status === 'SUBSCRIBED') {
        if (Object.keys(mine).length) void ch.track({ presence: mine });
        if (!settled) { settled = true; resolve(room); }
      } else if ((status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') && !settled) {
        settled = true;
        reject(Object.assign(new Error(err?.message ?? status), { code: status === 'TIMED_OUT' ? 'timeout' : 'upstream_error' }));
      }
    }, 10_000);

    const room: RoomLike = {
      async emit(topic, data) {
        const r = await ch.send({ type: 'broadcast', event: topic, payload: { from: me, data } });
        if (r !== 'ok') throw Object.assign(new Error(String(r)), { code: 'upstream_error' });
      },
      on(topic, handler) {
        const s = listeners.get(topic) ?? new Set();
        s.add(handler);
        listeners.set(topic, s);
        return () => { s.delete(handler); };
      },
      async presence(patch) {
        mine = { ...mine, ...patch };
        for (const k of Object.keys(mine)) if (mine[k] === null) delete mine[k];
        rebuild();
        if (connected) await ch.track({ presence: mine });
      },
      peers: () => snapshot,
      onPeers(handler) { peerFns.add(handler); setTimeout(() => handler({ peers: snapshot, joined: [], left: [], updated: [] }), 0); return () => { peerFns.delete(handler); }; },
      connected: () => connected,
      onConnection(handler) { connFns.add(handler); setTimeout(() => handler(connected), 0); return () => { connFns.delete(handler); }; },
      async leave() { await onLeave(); },
    };
  });
}

let lobbyPromise: Promise<LobbyRoom | null> | null = null;
/** The Supabase lobby (all COUNT players), or null if Realtime can't be reached. */
export function supabaseLobby(factory: Factory = realClient): Promise<LobbyRoom | null> {
  lobbyPromise ??= (async () => {
    if (!supabaseConfigured()) return null;
    try {
      const sb = await factory();
      const open = (name: string) => {
        const ch = sb.channel(`count:${name}`, { config: { broadcast: { self: false, ack: false }, presence: { key: ME, enabled: true } } });
        return adapt(ch, ME, () => sb.removeChannel(ch));
      };
      const lobby = (await open('lobby')) as LobbyRoom;
      const joined = new Map<string, Promise<RoomLike>>();
      return Object.assign(lobby, {
        join: (name: string) => {
          if (!joined.has(name)) joined.set(name, open(`t-${name}`).catch(e => { joined.delete(name); throw e; }));
          return joined.get(name)!.then(r => ({ ...r, leave: async () => { joined.delete(name); await r.leave?.(); } }));
        },
      });
    } catch {
      lobbyPromise = null; // allow a retry later
      return null;
    }
  })();
  return lobbyPromise;
}
/** Test hook. */
export const resetSupabaseLobby = () => { lobbyPromise = null; };
