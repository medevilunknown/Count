import { expect, test, type Browser, type Page } from '@playwright/test';

async function player(browser: Browser, name: string, mouse: RegExp, url = '/'): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto('/');
  await page.getByRole('button', { name: 'Profile', exact: true }).click();
  await page.fill('#name', name);
  await page.getByRole('radio', { name: mouse }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  if (url !== '/') await page.goto(url);
  return page;
}

test('two devices: create, invite link, ready, opening peek privacy, turns, leave', async ({ browser }) => {
  const host = await player(browser, 'Hosty', /Scout/);
  await host.getByRole('button', { name: 'Play', exact: true }).click();
  await host.getByRole('button', { name: 'Create table' }).click();
  const codeEl = host.locator('.code');
  await expect(codeEl).toHaveText(/^[A-Z2-9]{5}$/);
  const code = (await codeEl.textContent())!;

  // Second device opens the invite link
  const guest = await player(browser, 'Guesty', /Seer/, `/?room=${code}`);
  await expect(guest.getByText('Guesty (you)')).toBeVisible();
  await expect(host.getByText('Guesty')).toBeVisible();

  // Start is disabled until everyone is ready
  await expect(host.getByRole('button', { name: 'Start game' })).toBeDisabled();
  await host.getByRole('button', { name: 'Ready', exact: true }).click();
  await guest.getByRole('button', { name: 'Ready', exact: true }).click();
  await host.getByRole('button', { name: 'Start game' }).click();

  // Opening peek: each sees exactly their own two bottom cards face-up, nothing of the other's
  for (const p of [host, guest]) {
    await expect(p.getByRole('heading', { name: 'Your bottom two cards' })).toBeVisible();
    await expect(p.locator('.hand .card__flip.is-up')).toHaveCount(2);
    await expect(p.locator('.seats .card__flip.is-up')).toHaveCount(0);
  }
  const hostSeen = await host.locator('.hand .card').evaluateAll(els => els.map(e => e.getAttribute('aria-label')));
  const guestPage = await guest.locator('.seats').innerHTML();
  for (const label of hostSeen.filter(l => l && / of |Joker/.test(l))) expect(guestPage).not.toContain(label!.replace(/^Your .* card: /, ''));

  await host.getByRole('button', { name: /Got it/ }).click();
  await guest.getByRole('button', { name: /Got it/ }).click();
  for (const p of [host, guest]) await expect(p.locator('.hand .card__flip.is-up')).toHaveCount(0);
  // The first card of the pile can be jumped; both pass
  for (const p of [host, guest]) await p.getByRole('button', { name: 'No jump' }).click();

  // Exactly one device has the turn
  const hostTurn = await host.getByRole('button', { name: 'Draw', exact: true }).isVisible();
  const cur = hostTurn ? host : guest, other = hostTurn ? guest : host;
  await expect(other.getByRole('button', { name: 'Draw', exact: true })).toHaveCount(0);

  // Draw from the deck: only the drawer sees the card
  await cur.getByRole('button', { name: 'Draw', exact: true }).click();
  await expect(cur.getByText('You drew')).toBeVisible();
  await expect(other.getByText('Holding')).toBeVisible();
  await expect(other.locator('.held .card__flip.is-up')).toHaveCount(0);
  await expect(cur.locator('.held .card__flip.is-up')).toHaveCount(1);

  // Replace the top-left card, which ends the turn and passes it over
  await cur.getByRole('button', { name: /Your top-left card/ }).click();
  await cur.getByRole('button', { name: 'Swap in', exact: true }).click();
  // The replaced card is on the pile: a jump window opens for both devices
  for (const p of [cur, other]) await expect(p.locator('.pile__label', { hasText: 'Jump on it!' })).toBeVisible();
  await expect(other.getByRole('button', { name: 'Draw', exact: true })).toBeVisible({ timeout: 6_000 });

  // Guest leaves: host sees a bot take over and play continues
  await (other === guest ? guest : host).getByRole('button', { name: 'Menu' }).click();
  await (other === guest ? guest : host).getByRole('button', { name: 'Leave match' }).click();
  await (other === guest ? guest : host).getByRole('button', { name: 'Leave', exact: true }).click();
  const stayer = other === guest ? host : guest;
  await expect(stayer.locator('.seat__score', { hasText: 'Bot' })).toBeVisible({ timeout: 15_000 });
});

test('invalid invite link shows a friendly error', async ({ browser }) => {
  const p = await player(browser, 'Lost', /Guardian/, '/?room=ZZZZZ');
  await expect(p.getByRole('alert')).toContainText('No table with that code');
});

test('practice match is playable offline-style with bots on a phone', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.getByRole('button', { name: 'Start practice' }).click();
  await page.getByRole('button', { name: /Got it/ }).click();
  await expect(page.getByRole('button', { name: 'COUNT', exact: true })).toBeEnabled({ timeout: 40_000 });
  await page.getByRole('button', { name: 'COUNT', exact: true }).click();
  await page.getByRole('button', { name: 'Call COUNT' }).click();
  await expect(page.getByRole('button', { name: 'Next round' })).toBeVisible({ timeout: 40_000 });
  await expect(page.locator('.reveal-list li')).toHaveCount(4);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
});

test('every interactive control is at least 44×44', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.getByRole('button', { name: 'Start practice' }).click();
  await page.getByRole('button', { name: /Got it/ }).click();
  await expect(page.getByRole('button', { name: 'No jump' })).toBeVisible();
  const smallJump = await page.evaluate(() => [...document.querySelectorAll('button:not([disabled])')].map(b => { const r = b.getBoundingClientRect(); return { n: b.getAttribute('aria-label') ?? b.textContent, w: r.width, h: r.height }; }).filter(r => r.w > 0 && (r.w < 44 || r.h < 44)));
  expect(smallJump).toEqual([]);
  await expect(page.getByRole('button', { name: 'Draw', exact: true })).toBeVisible({ timeout: 40_000 });
  const small = await page.evaluate(() => [...document.querySelectorAll('button:not([disabled])')].map(b => { const r = b.getBoundingClientRect(); return { n: b.getAttribute('aria-label') ?? b.textContent, w: r.width, h: r.height }; }).filter(r => r.w > 0 && (r.w < 44 || r.h < 44)));
  expect(small).toEqual([]);
});

test('jumping in practice: tapping a card in the jump window jumps or fouls', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.getByRole('button', { name: 'Start practice' }).click();
  await page.getByRole('button', { name: /Got it/ }).click();
  await expect(page.locator('.pile__label', { hasText: 'Jump on it!' })).toBeVisible();
  await page.getByRole('button', { name: /Your top-left card.*Tap to jump/ }).click();
  await expect(page.getByRole('alert')).toContainText(/Jump!|Foul/);
  const cards = await page.locator('.hand .card').count();
  const empty = await page.locator('.hand .card img[src*="slot"]').count();
  // a jump empties a position; a foul adds a fifth card
  expect(empty === 1 || cards === 5).toBe(true);
});

test('8-player practice with CABO variations fits a phone', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.locator('.seg--many').getByRole('button', { name: '7', exact: true }).click();
  await page.getByRole('switch', { name: /2×3 grid/ }).click();
  await page.getByRole('switch', { name: /Super Jump/ }).click();
  await page.getByRole('button', { name: 'Start practice' }).click();
  await expect(page.getByRole('heading', { name: 'Your bottom three cards' })).toBeVisible();
  await expect(page.locator('.hand .card')).toHaveCount(6);
  await expect(page.locator('.hand .card__flip.is-up')).toHaveCount(3);
  await expect(page.locator('.seats .seat')).toHaveCount(7);
  await page.getByRole('button', { name: /Got it/ }).click();
  await expect(page.getByRole('button', { name: 'Their card' })).toBeVisible({ timeout: 40_000 }); // bots may jump the first card before we look
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
  const hand = await page.locator('.hand').boundingBox();
  const vp = page.viewportSize()!;
  expect(hand!.x + hand!.width).toBeLessThanOrEqual(vp.width + 1);
  // reset the saved variations for other tests
  await page.evaluate(() => localStorage.removeItem('count.rules'));
});
