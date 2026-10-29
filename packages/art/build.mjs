// Builds every COUNT art asset: SVG source -> PNG@2x + WebP, plus tokens.css/json and manifest.json.
// Usage: PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers node build.mjs [--only=cards,chars,ui,scene]
import fs from 'node:fs/promises';
import path from 'node:path';
import { withRenderer } from './src/render.mjs';
import { tokens, suits, ranks } from './src/tokens.mjs';
import { cardFront, cardFrontEmblem, cardFrontPhone, jokerFront, cardBack, cardSlot } from './src/cards.mjs';
import { cast, portrait, avatar } from './src/characters.mjs';
import { logo, flowerSprig, frame, frameNames, seatPlate, lantern, vineCorner, icon, iconNames } from './src/ui.mjs';
import { table, menuBackdrop } from './src/scene.mjs';

const OUT = path.resolve('dist');
// Painted overrides: drop PNG/JPG/WebP files into painted/ (see painted/README.md) and they replace the code-drawn art.
const paintedFile = async rel => { for (const ext of ['png', 'jpg', 'webp']) { try { const b = await fs.readFile(path.resolve('painted', `${rel}.${ext}`)); return `data:image/${ext === 'jpg' ? 'jpeg' : ext};base64,${b.toString('base64')}`; } catch {} } return null; };
const imgDoc = (w, h, href) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><image href="${href}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice"/></svg>`;
const only = (process.argv.find(a => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
const want = k => !only.length || only.includes(k);
const manifest = { jokers: {}, cards: {}, cardsEmblem: {}, cardsPhone: {}, backs: {}, characters: {}, avatars: {}, ui: {}, icons: {}, scenes: {} };

const jobs = [];
const add = (group, key, rel, svg, opts) => { jobs.push({ rel, svg, opts }); manifest[group][key] = rel.replace(/\.svg$/, ''); };

if (want('cards')) {
  let seed = 20;
  for (const s of Object.keys(suits)) for (const rk of ranks) add('cards', `${rk.r}-${s}`, `cards/${rk.r}-${s}.svg`, cardFront(rk, s, seed++), { webpWidths: [120, 180] });
  seed = 20;
  for (const s of Object.keys(suits)) for (const rk of ranks) add('cardsEmblem', `${rk.r}-${s}`, `cards-emblem/${rk.r}-${s}.svg`, cardFrontEmblem(rk, s, seed++), { webpWidths: [120, 180] });
  seed = 20;
  for (const s of Object.keys(suits)) for (const rk of ranks) add('cardsPhone', `${rk.r}-${s}`, `cards-phone/${rk.r}-${s}.svg`, cardFrontPhone(rk, s, seed++), { webpWidths: [120, 180] });
  for (const jv of ['dusk', 'grove']) for (const [vk, vv] of [['0', 0], ['m1', -1]])
    add('jokers', `${jv}-${vk}`, `jokers/joker-${jv}-${vk}.svg`, jokerFront(jv, vv, jv === 'dusk' ? 90 : 91), { webpWidths: [120, 180] });
  add('backs', 'bark', 'cards/back-bark.svg', cardBack('bark'), { webpWidths: [120, 180] });
  add('backs', 'sage', 'cards/back-sage.svg', cardBack('sage'), { webpWidths: [120, 180] });
  add('backs', 'dusk', 'cards/back-dusk.svg', cardBack('dusk'), { webpWidths: [120, 180] });
  add('backs', 'slot', 'cards/slot.svg', cardSlot(), { webpWidths: [120, 180] });
}
if (want('chars')) for (const k of Object.keys(cast)) {
  const pf = await paintedFile(`characters/${k}`);
  add('characters', k, `characters/${k}.svg`, pf ? imgDoc(512, 512, pf) : portrait(k), { webpWidths: [240] });
  add('avatars', k, `avatars/${k}.svg`, avatar(k, { painted: pf }), { webpWidths: [96] });
  add('avatars', `${k}-active`, `avatars/${k}-active.svg`, avatar(k, { active: true, painted: pf }), { webpWidths: [96] });
}
if (want('ui')) {
  add('ui', 'logo', 'ui/logo.svg', logo(), { webpWidths: [320] });
  for (const f of frameNames) add('ui', f, `ui/${f}.svg`, frame(f));
  add('ui', 'seat-plate', 'ui/seat-plate.svg', seatPlate());
  add('ui', 'lantern', 'ui/lantern.svg', lantern(true));
  add('ui', 'lantern-off', 'ui/lantern-off.svg', lantern(false));
  add('ui', 'flower-sprig', 'ui/flower-sprig.svg', flowerSprig());
  add('ui', 'vine-corner', 'ui/vine-corner.svg', vineCorner());
  for (const n of iconNames) add('icons', n, `icons/${n}.svg`, icon(n));
}
if (want('scene')) {
  const pd = await paintedFile('scenes/table-desktop'), pm = await paintedFile('scenes/table-mobile'), pl = await paintedFile('scenes/menu');
  add('scenes', 'table-desktop', 'scenes/table-desktop.svg', pd ? imgDoc(1024, 576, pd) : table(), { webpWidths: [1600, 1024] });
  add('scenes', 'table-mobile', 'scenes/table-mobile.svg', pm ? imgDoc(585, 1040, pm) : table({ w: 780, h: 1688, cx: 390, cy: 800, rx: 360, ry: 420, seed: 9, mobile: true }), { webpWidths: [780, 430] });
  const plo = await paintedFile('scenes/loading');
  if (plo) add('scenes', 'loading', 'scenes/loading.svg', imgDoc(768, 768, plo), { webpWidths: [768, 430] });
  add('scenes', 'menu', 'scenes/menu.svg', pl ? imgDoc(585, 1024, pl) : menuBackdrop(), { webpWidths: pl ? [780, 430] : [1600, 800] });
}

for (const j of jobs) { const p = path.join(OUT, 'svg', j.rel); await fs.mkdir(path.dirname(p), { recursive: true }); await fs.writeFile(p, j.svg); }
await withRenderer(async render => {
  let i = 0;
  for (const j of jobs) { await render(j.svg, path.join(OUT, 'raster', j.rel.replace(/\.svg$/, '.png')), j.opts); if (++i % 20 === 0) console.log(`rendered ${i}/${jobs.length}`); }
});

// tokens for the web client
const cssVars = [];
for (const [k, v] of Object.entries(tokens.color)) cssVars.push(`--c-${k.replace(/[A-Z]/g, m => '-' + m.toLowerCase())}: ${v};`);
for (const [k, v] of Object.entries(tokens.font)) cssVars.push(`--font-${k}: ${v};`);
for (const [k, v] of Object.entries(tokens.radius)) cssVars.push(`--r-${k}: ${v}px;`);
for (const [k, v] of Object.entries(tokens.space)) cssVars.push(`--s-${k}: ${v}px;`);
for (const [k, v] of Object.entries(tokens.shadow)) cssVars.push(`--shadow-${k.replace(/[A-Z]/g, m => '-' + m.toLowerCase())}: ${v};`);
for (const [k, v] of Object.entries(tokens.motion)) if (typeof v !== 'object') cssVars.push(`--m-${k.replace(/[A-Z]/g, m => '-' + m.toLowerCase())}: ${typeof v === 'number' ? v + 'ms' : v};`);
cssVars.push('--touch: 44px;');
await fs.writeFile(path.join(OUT, 'tokens.css'), `/* generated by packages/art/build.mjs — do not edit */\n:root{\n  ${cssVars.join('\n  ')}\n}\n@media (prefers-reduced-motion: reduce){:root{--m-fast:0ms;--m-base:0ms;--m-slow:0ms;--m-flip:0ms;--m-deal:0ms;}}\n`);
await fs.writeFile(path.join(OUT, 'tokens.json'), JSON.stringify(tokens, null, 2));
const old = await fs.readFile(path.join(OUT, 'manifest.json'), 'utf8').then(JSON.parse).catch(() => ({}));
for (const g of Object.keys(manifest)) if (!Object.keys(manifest[g]).length && old[g]) manifest[g] = old[g];
await fs.writeFile(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(`done: ${jobs.length} assets`);
