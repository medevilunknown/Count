import { describe, expect, it } from 'vitest';
import type { JoinOptions } from '@count/engine';

/**
 * A stand-in for Supabase Realtime with the same semantics the adapter relies on:
 * broadcast to everyone else on a channel (self: false), presence keyed by `config.presence.key`
 * with `track()` replacing that key's state, `presenceState()` as { key: [meta] }, and a 'sync'
 * event after every change. Each test "client" gets its own supabase-js-like object.
 */
type Fn = (x: never) => void;
class Hub {
  chans = new Map<string, Set<FakeChannel>>();
  wire: unknown[] = [];
}
class FakeChannel {
  private bindings: { type: string; filter: { event?: string }; fn: Fn }[] = [];
  state: Record<string, unknown> | null = null;
  constructor(private hub: Hub, readonly name: string, private key: string) {}
  on(type: string, filter: { event?: string }, fn: Fn) { this.bindings.push({ type, filter, fn }); return this; }
  subscribe(cb: (s: string) => void) {
    const set = this.hub.chans.get(this.name) ?? new Set();
    set.add(this); this.hub.chans.set(this.name, set);
    setTimeout(() => { cb('SUBSCRIBED'); this.syncAll(); }, 2);
    return this;
  }
  presenceState() {
    const out: Record<string, unknown[]> = {};
    for (const c of this.hub.chans.get(this.name) ?? []) if (c.state) out[c.key] = [{ ...c.state, presence_ref: 'x' }];
    return out;
  }
  async track(payload: Record<string, unknown>) {
    if (JSON.stringify(payload).length > 8000) return 'error';
    this.hub.wire.push(payload);
    this.state = payload; setTimeout(() => this.syncAll(), 2); return 'ok';
  }
  async send(m: { type: string; event: string; payload: unknown }) {
    this.hub.wire.push(m.payload);
    setTimeout(() => { for (const c of this.hub.chans.get(this.name) ?? []) if (c !== this) c.fire('broadcast', m.event, { payload: m.payload }); }, 2);
    return 'ok';
  }
  fire(type: string, event: string, arg: unknown) { for (const b of this.bindings) if (b.type === type && b.filter.event === event) (b.fn as (a: unknown) => void)(arg); }
  syncAll() { for (const c of this.hub.chans.get(this.name) ?? []) c.fire('presence', 'sync', undefined); }
  leave() { this.hub.chans.get(this.name)?.delete(this); this.syncAll(); }
}
const fakeClient = (hub: Hub) => async () => ({
  channel: (name: string, opts: { config: { presence: { key: string } } }) => new FakeChannel(hub, name, opts.config.presence.key),
  removeChannel: async (c: FakeChannel) => { c.leave(); return 'ok'; },
}) as never;

const who = (n: number): JoinOptions => ({ playerId: `player-${n}-aaaaaaaa`, secret: `secret-${n}-bbbbbbbbbbbbbbbb`, name: `Mouse ${n}`, character: 'scout' });
const until = async (what: string, ok: () => boolean, ms = 6000) => {
  const end = Date.now() + ms;
  while (!ok()) { if (Date.now() > end) throw new Error(`timed out waiting for ${what}`); await new Promise(r => setTimeout(r, 10)); }
};

/** Each simulated device needs its own module instance (the lobby and peer id are per page). */
async function device(hub: Hub) {
  const { vi } = await import('vitest');
  vi.resetModules();
  const supa = await import('../src/net/supa');
  const conn = await import('../src/net/roomconn');
  const lobby = () => supa.supabaseLobby(fakeClient(hub));
  return { lobby, ...conn };
}

describe('online tables over Supabase Realtime', () => {
  it('host creates, friend joins by code, bots fill, both play; the wire carries only ciphertext', async () => {
    const hub = new Hub();
    const a = await device(hub), b = await device(hub);
    const host = new a.RoomHostConn(who(1), { isPublic: false, lobby: a.lobby });
    await until('host lobby', () => !!host.get().lobby);
    const guest = new b.RoomGuestConn(host.code, who(2), b.lobby);
    await until('guest joined', () => (guest.get().lobby?.members.length ?? 0) === 2 && host.get().lobby!.members.length === 2);
    host.send({ t: 'fillBots' });
    await until('bots seen by guest', () => guest.get().lobby!.members.length === 4);
    guest.send({ t: 'ready', ready: true });
    await until('guest ready', () => !!host.get().lobby!.members.find(m => m.id === who(2).playerId)?.ready);
    host.send({ t: 'ready', ready: true });
    host.send({ t: 'start' });
    await until('guest view', () => !!guest.get().view);
    expect(guest.get().view!.players[guest.get().view!.seat].id).toBe(who(2).playerId);
    guest.act({ type: 'peekDone' });
    await until('peek done', () => guest.get().view?.peekPending === false);
    const wire = JSON.stringify(hub.wire);
    for (const leak of ['"rank"', '"suit"', 'Mouse 2', 'secret-2']) expect(wire).not.toContain(leak);
    guest.leave(); host.leave();
  }, 20_000);

  it('quick match finds a public table advertised in the Supabase lobby', async () => {
    const hub = new Hub();
    const a = await device(hub), b = await device(hub);
    const host = new a.RoomHostConn(who(1), { isPublic: true, lobby: a.lobby });
    await until('host lobby', () => !!host.get().lobby);
    await new Promise(r => setTimeout(r, 50));
    expect(await b.findPublicTable(b.lobby, 800)).toBe(host.code);
    host.leave();
  }, 20_000);

  it('if Supabase cannot be reached, Create table still works with bots', async () => {
    const { vi } = await import('vitest');
    vi.resetModules();
    const supa = await import('../src/net/supa');
    const conn = await import('../src/net/roomconn');
    const failing = async () => ({ channel: () => ({ on() { return this; }, subscribe(cb: (s: string) => void) { setTimeout(() => cb('CHANNEL_ERROR'), 2); return this; } }), removeChannel: async () => 'ok' }) as never;
    const host = new conn.RoomHostConn(who(1), { isPublic: false, lobby: () => supa.supabaseLobby(failing) });
    await until('notice', () => /still play with bots/.test(host.get().lastError ?? ''));
    host.send({ t: 'fillBots' });
    expect(host.get().lobby!.members).toHaveLength(4);
    host.leave();
  }, 20_000);
});
