import { describe, expect, it } from 'vitest';
import type { JoinOptions } from '@count/engine';
import type { LobbyRoom, PeersChange, RoomLike, RoomMessage, RoomPeer } from '../src/net/roomlink';
import { findPublicTable, RoomGuestConn, RoomHostConn } from '../src/net/roomconn';
import type { GameConn } from '../src/net/store';

/**
 * An in-memory stand-in for the claude.ai page room: every viewer hears every emit and every
 * presence change, with async delivery, exactly like the real thing. Lets us run host + guest + an
 * eavesdropper in one process.
 */
class Hub {
  rooms = new Map<string, Map<string, Member>>();
  wire: unknown[] = [];
  private n = 0;
  viewer(): () => Promise<LobbyRoom> {
    const make = (name: string): RoomLike & { join?: (n: string) => Promise<RoomLike> } => {
      const members = this.rooms.get(name) ?? new Map<string, Member>();
      this.rooms.set(name, members);
      const me: Member = { peer: `p${++this.n}`, presence: {}, on: new Map(), peersFns: new Set(), canEmit: true };
      members.set(me.peer, me);
      const peerList = (viewer: Member): RoomPeer[] => [...members.values()].map(m => ({
        peer: m.peer, by: null, isMe: m === viewer, sameTab: m === viewer, kind: 'user', guest: false, presence: m.presence, updatedAt: 0,
      }));
      const notify = () => setTimeout(() => {
        for (const m of members.values()) { const peers = peerList(m); const c: PeersChange = { peers, joined: [], left: [], updated: [] }; m.peersFns.forEach(f => f(c)); }
      }, 1);
      notify();
      return {
        async emit(topic, data) {
          if (!me.canEmit) throw Object.assign(new Error('no'), { code: 'not_permitted' });
          if (JSON.stringify(data).length > 4096) throw Object.assign(new Error('too big'), { code: 'too_large' });
          hub.wire.push(data);
          setTimeout(() => { for (const m of members.values()) if (m !== me) m.on.get(topic)?.forEach(f => f({ topic, data, peer: me.peer, by: null, isMe: false, sameTab: false, kind: 'user', guest: false })); }, 1);
        },
        on(topic, fn) { const s = me.on.get(topic) ?? new Set(); s.add(fn); me.on.set(topic, s); return () => s.delete(fn); },
        async presence(patch) {
          if (JSON.stringify({ ...me.presence, ...patch }).length > 4096) throw Object.assign(new Error('too big'), { code: 'too_large' });
          hub.wire.push(patch);
          me.presence = { ...me.presence, ...patch };
          notify();
        },
        peers: () => peerList(me),
        onPeers(fn) { me.peersFns.add(fn); setTimeout(() => fn({ peers: peerList(me), joined: [], left: [], updated: [] }), 1); return () => me.peersFns.delete(fn); },
        connected: () => true,
        onConnection: () => () => undefined,
        async leave() { members.delete(me.peer); notify(); },
      };
    };
    const hub = this;
    const lobby = make('__lobby') as LobbyRoom;
    lobby.join = async (name: string) => make(name);
    return async () => lobby;
  }
}
interface Member { peer: string; presence: Record<string, unknown>; on: Map<string, Set<(m: RoomMessage) => void>>; peersFns: Set<(c: PeersChange) => void>; canEmit: boolean }

const who = (n: number): JoinOptions => ({ playerId: `player-${n}-aaaaaaaa`, secret: `secret-${n}-bbbbbbbbbbbbbbbb`, name: `Mouse ${n}`, character: 'scout' });
const until = async (what: string, ok: () => boolean, ms = 6000) => {
  const end = Date.now() + ms;
  while (!ok()) { if (Date.now() > end) throw new Error(`timed out waiting for ${what}`); await new Promise(r => setTimeout(r, 10)); }
};
const lobbyCount = (c: GameConn) => c.get().lobby?.members.length ?? 0;

describe('page-room online play (no server)', () => {
  it('a guest joins by code, the host fills with bots, and both play the same match', async () => {
    const hub = new Hub();
    const host = new RoomHostConn(who(1), { isPublic: false, mode: 'rounds3', lobby: hub.viewer() });
    await until('host open', () => host.get().status === 'open');
    const guest = new RoomGuestConn(host.code, who(2), hub.viewer());
    await until('guest in lobby', () => lobbyCount(guest) === 2 && lobbyCount(host) === 2);

    host.send({ t: 'fillBots' });
    await until('bots visible to guest', () => lobbyCount(guest) === 4);
    expect(guest.get().lobby!.members.filter(m => m.bot)).toHaveLength(2);

    guest.send({ t: 'ready', ready: true });
    await until('guest ready', () => !!host.get().lobby!.members.find(m => m.id === who(2).playerId)?.ready);
    host.send({ t: 'ready', ready: true });
    host.send({ t: 'start' });
    await until('guest has a view', () => !!guest.get().view);
    const gv = guest.get().view!;
    expect(gv.players).toHaveLength(4);
    expect(gv.players[gv.seat].id).toBe(who(2).playerId);
    expect(host.get().view!.seat).not.toBe(gv.seat);

    // The guest's opening peek round-trips through the host's Table.
    expect(gv.phase).toBe('PRIVATE_PEEK');
    expect(gv.peekPending).toBe(true);
    guest.act({ type: 'peekDone' });
    await until('peek acknowledged', () => guest.get().view?.peekPending === false);

    // Leaving hands the seat to a bot, visibly.
    guest.leave();
    await until('bot took the seat', () => host.get().view?.players[gv.seat].bot === true);
    host.leave();
  }, 20_000);

  it('an eavesdropper on the room sees only ciphertext', async () => {
    const hub = new Hub();
    const host = new RoomHostConn(who(1), { isPublic: false, lobby: hub.viewer() });
    await until('host open', () => host.get().status === 'open');
    const guest = new RoomGuestConn(host.code, who(2), hub.viewer());
    await until('guest in lobby', () => lobbyCount(guest) === 2);
    guest.send({ t: 'ready', ready: true });
    await until('ready', () => !!host.get().lobby!.members.find(m => m.id === who(2).playerId)?.ready);
    host.send({ t: 'ready', ready: true });
    host.send({ t: 'start' });
    await until('guest view', () => !!guest.get().view);
    const all = JSON.stringify(hub.wire);
    for (const leak of ['"rank"', '"suit"', 'Mouse 2', 'secret-2', '"hands"', 'peekPending']) expect(all).not.toContain(leak);
    guest.leave(); host.leave();
  }, 20_000);

  it('a second guest using the same player id with a wrong secret is refused', async () => {
    const hub = new Hub();
    const host = new RoomHostConn(who(1), { isPublic: false, lobby: hub.viewer() });
    await until('host open', () => host.get().status === 'open');
    const a = new RoomGuestConn(host.code, who(2), hub.viewer());
    await until('a joined', () => lobbyCount(a) === 2);
    const b = new RoomGuestConn(host.code, { ...who(2), secret: 'another-secret-cccccccc' }, hub.viewer());
    await until('b refused', () => b.get().status === 'error');
    expect(b.get().error).toMatch(/already in this room/);
    expect(lobbyCount(host)).toBe(2);
    a.leave(); b.leave(); host.leave();
  }, 20_000);

  it('quick match finds an advertised public table', async () => {
    const hub = new Hub();
    const host = new RoomHostConn(who(1), { isPublic: true, lobby: hub.viewer() });
    await until('host open', () => host.get().status === 'open');
    const seeker = hub.viewer();
    expect(await findPublicTable(seeker, 500)).toBe(host.code);
    host.leave();
    await new Promise(r => setTimeout(r, 50));
    expect(await findPublicTable(seeker, 200)).toBeNull();
  }, 20_000);

  it('a host without send permission is told why', async () => {
    const hub = new Hub();
    const viewer = hub.viewer();
    const orig = hub.viewer;
    void orig;
    const lobby = await viewer();
    const join = lobby.join.bind(lobby);
    lobby.join = async (name: string) => { const r = await join(name); return { ...r, emit: async () => { throw Object.assign(new Error('no'), { code: 'not_permitted' }); } }; };
    const host = new RoomHostConn(who(1), { isPublic: false, lobby: async () => lobby });
    await until('notice', () => /Contributor/.test(host.get().lastError ?? ''));
    expect(host.get().status).toBe('open'); // the table still works, with bots
  });

  it('with no live room at all, Create table still opens at once and plays with bots', async () => {
    const host = new RoomHostConn(who(1), { isPublic: false, lobby: async () => null });
    await until('lobby', () => lobbyCount(host) === 1);
    await until('notice', () => /still play with bots/.test(host.get().lastError ?? ''));
    host.send({ t: 'fillBots' });
    expect(lobbyCount(host)).toBe(4);
    host.send({ t: 'ready', ready: true });
    host.send({ t: 'start' });
    expect(host.get().view?.players).toHaveLength(4);
    host.leave();
  });

  it('a lobby that never answers does not hang the table', async () => {
    const host = new RoomHostConn(who(1), { isPublic: false, lobby: () => new Promise(() => undefined) });
    await until('lobby', () => lobbyCount(host) === 1, 1000);
    host.leave();
  });
});
