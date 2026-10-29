import { expect, test, type Browser, type Page } from '@playwright/test';

/**
 * Online play inside the claude.ai page, with no game server involved: each browser context gets a fake
 * `window.claude.use('room')`, relayed between contexts by the test (like the real page room: everyone in a
 * named room hears every emit and presence change). The game server only serves files here.
 */
const FAKE_ROOM = () => {
  type Fn = (x: unknown) => void;
  const me = Math.random().toString(36).slice(2, 10);
  const rooms = new Map<string, { peers: Map<string, Record<string, unknown>>; on: Map<string, Set<Fn>>; peerFns: Set<Fn> }>();
  const send = (m: unknown) => (window as unknown as { __hubSend: (s: string) => void }).__hubSend(JSON.stringify(m));
  const list = (name: string) => [...rooms.get(name)!.peers].map(([peer, presence]) => ({ peer, presence, by: null, isMe: peer === me, sameTab: peer === me, kind: 'user', guest: false, updatedAt: 0 }));
  const notify = (name: string) => { const r = rooms.get(name)!; const peers = list(name); r.peerFns.forEach(f => f({ peers, joined: [], left: [], updated: [] })); };
  (window as unknown as { __hubRecv: (s: string) => void }).__hubRecv = (s: string) => {
    const m = JSON.parse(s);
    const r = rooms.get(m.room);
    if (!r || m.peer === me) return;
    if (m.k === 'presence') { r.peers.set(m.peer, m.presence); notify(m.room); if (m.ask) send({ k: 'presence', room: m.room, peer: me, presence: r.peers.get(me) }); }
    else if (m.k === 'leave') { r.peers.delete(m.peer); notify(m.room); }
    else if (m.k === 'emit') r.on.get(m.topic)?.forEach(f => f({ topic: m.topic, data: m.data, peer: m.peer, by: null, isMe: false, sameTab: false, kind: 'user', guest: false }));
  };
  const make = (name: string) => {
    const r = { peers: new Map([[me, {}]]), on: new Map<string, Set<Fn>>(), peerFns: new Set<Fn>() };
    rooms.set(name, r);
    send({ k: 'presence', room: name, peer: me, presence: {}, ask: true });
    return {
      async emit(topic: string, data: unknown) { send({ k: 'emit', room: name, peer: me, topic, data }); },
      on(topic: string, fn: Fn) { const s = r.on.get(topic) ?? new Set(); s.add(fn); r.on.set(topic, s); return () => s.delete(fn); },
      async presence(patch: Record<string, unknown>) { r.peers.set(me, { ...r.peers.get(me), ...patch }); send({ k: 'presence', room: name, peer: me, presence: r.peers.get(me) }); notify(name); },
      peers: () => list(name),
      onPeers(fn: Fn) { r.peerFns.add(fn); setTimeout(() => fn({ peers: list(name), joined: [], left: [], updated: [] }), 0); return () => r.peerFns.delete(fn); },
      connected: () => true,
      onConnection: () => () => undefined,
      async leave() { rooms.delete(name); send({ k: 'leave', room: name, peer: me }); },
      join: async (n: string) => make(n),
    };
  };
  let lobby: ReturnType<typeof make> | null = null;
  (window as unknown as { claude: unknown }).claude = { use: async (n: string) => (n === 'room' ? (lobby ??= make('__lobby')) : null) };
};

const pages: Page[] = [];
async function roomPlayer(browser: Browser, name: string, mouse: RegExp): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true });
  await ctx.exposeFunction('__hubSend', (s: string) => { for (const p of pages) if (!p.isClosed()) void p.evaluate(m => (window as unknown as { __hubRecv?: (s: string) => void }).__hubRecv?.(m), s).catch(() => undefined); });
  await ctx.addInitScript(FAKE_ROOM);
  const page = await ctx.newPage();
  pages.push(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Profile', exact: true }).click();
  await page.fill('#name', name);
  await page.getByRole('radio', { name: mouse }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  return page;
}

test('page-room table: host creates, friend joins by code, fill with bots, play', async ({ browser }) => {
  pages.length = 0;
  const host = await roomPlayer(browser, 'Hosty', /Scout/);
  await host.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(host.getByText(/Your table lives on this page/)).toBeVisible();
  await host.getByRole('button', { name: 'Create table' }).click();
  const code = (await host.locator('.code').textContent({ timeout: 10_000 }))!.trim();
  expect(code).toMatch(/^[A-Z2-9]{5}$/);
  await expect(host.getByText(/Keep this page open/)).toBeVisible();

  const guest = await roomPlayer(browser, 'Guesty', /Seer/);
  await guest.getByRole('button', { name: 'Play', exact: true }).click();
  await guest.getByRole('button', { name: 'Join with code' }).click();
  await guest.locator('input').first().fill(code);
  await guest.getByRole('button', { name: /^Join/ }).last().click();
  await expect(guest.getByText('Guesty (you)')).toBeVisible({ timeout: 15_000 });
  await expect(host.getByText('Guesty')).toBeVisible();

  await host.getByRole('button', { name: 'Fill with bots' }).click();
  await expect(guest.getByText(/Bramble/).first()).toBeVisible({ timeout: 10_000 });

  await host.getByRole('button', { name: 'Ready', exact: true }).click();
  await guest.getByRole('button', { name: 'Ready', exact: true }).click();
  await host.getByRole('button', { name: 'Start game' }).click();
  for (const p of [host, guest]) {
    await expect(p.getByRole('heading', { name: 'Your bottom two cards' })).toBeVisible({ timeout: 15_000 });
    await expect(p.locator('.hand .card__flip.is-up')).toHaveCount(2);
    await expect(p.locator('.seats .card__flip.is-up')).toHaveCount(0);
  }
  for (const p of [host, guest]) await p.getByRole('button', { name: /Got it/ }).click();
  // The guest sees the jump window over the room, and can pass
  await expect(guest.getByRole('button', { name: 'No jump' })).toBeVisible({ timeout: 10_000 });
  await guest.getByRole('button', { name: 'No jump' }).click();
  // Bots take their turns over the room; someone's turn arrives for each human eventually.
  await expect(guest.locator('.seats')).toBeVisible();
  await expect(guest.getByRole('button', { name: /Draw|COUNT/ }).first()).toBeVisible({ timeout: 45_000 });
});

test('quick match on the page fills with bots when nobody else comes', async ({ browser }) => {
  pages.length = 0;
  test.setTimeout(60_000);
  const solo = await roomPlayer(browser, 'Solo', /Guardian/);
  await solo.getByRole('button', { name: 'Play', exact: true }).click();
  await solo.getByRole('button', { name: 'Quick match' }).click();
  await expect(solo.getByText('Solo (you)')).toBeVisible({ timeout: 10_000 });
  await expect(solo.getByText(/Bramble/)).toBeVisible({ timeout: 30_000 });
});

test('on a page with no live room, Create table still works with bots', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => { (window as unknown as { claude: unknown }).claude = { use: async () => null }; });
  const page = await ctx.newPage();
  await page.goto('/');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.getByRole('button', { name: 'Create table' }).click();
  await expect(page.locator('.code')).toHaveText(/^[A-Z2-9]{5}$/, { timeout: 5_000 });
  await expect(page.getByRole('alert')).toContainText(/still play with bots/, { timeout: 15_000 });
  await page.getByRole('button', { name: 'Fill with bots' }).click();
  await page.getByRole('button', { name: 'Ready', exact: true }).click();
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(page.getByRole('heading', { name: 'Your bottom two cards' })).toBeVisible();
});
