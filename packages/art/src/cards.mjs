import { color as C, suits, ranks, font } from './tokens.mjs';
import { wc, inkLine, circ, ell, rrect, pip, powerIcon, svgDoc } from './lib.mjs';

export const W = 250, H = 350;

const POWER = {
  peek: { label: 'PEEK', fill: C.sage300, text: '#2f3a28' },
  spy:  { label: 'SPY',  fill: '#e3c47e', text: '#4a3510' },
  swap: { label: 'SWAP', fill: '#d6b28c', text: '#4a2c18' },
};

const L = 92, M = 125, R = 158;
const layout = {
  2: [[M, 96], [M, 232]],
  3: [[M, 92], [M, 164], [M, 236]],
  4: [[L, 100], [R, 100], [L, 228], [R, 228]],
  5: [[L, 96], [R, 96], [M, 164], [L, 232], [R, 232]],
  6: [[L, 92], [R, 92], [L, 164], [R, 164], [L, 236], [R, 236]],
  7: [[L, 92], [R, 92], [M, 128], [L, 164], [R, 164], [L, 236], [R, 236]],
  8: [[L, 92], [R, 92], [M, 128], [L, 164], [R, 164], [M, 200], [L, 236], [R, 236]],
  9: [[L, 88], [R, 88], [L, 138], [R, 138], [M, 163], [L, 188], [R, 188], [L, 238], [R, 238]],
  10: [[L, 88], [R, 88], [M, 113], [L, 138], [R, 138], [L, 188], [R, 188], [M, 213], [L, 238], [R, 238]],
};
const pipScale = n => (n <= 3 ? 0.62 : n <= 6 ? 0.54 : n <= 8 ? 0.46 : 0.41);

function cornerFlourish(x, y, sx, sy) {
  return `<g transform="translate(${x},${y}) scale(${sx},${sy})" opacity=".8">
    ${inkLine('M0,22 C0,8 8,0 22,0', 1.4, C.inkSoft)}
    ${inkLine('M6,16 C10,10 14,8 18,6', 1, C.inkFaint)}
    ${wc('M4,4 C10,0 14,4 12,10 C6,12 2,10 4,4Z', C.sage300, { w: 1.1 })}</g>`;
}

function cardBase(seed) {
  return `
    <path d="${rrect(3, 3, W - 6, H - 6, 16)}" fill="${C.parchment}" filter="url(#paper)"/>
    <path d="${rrect(3, 3, W - 6, H - 6, 16)}" fill="url(#vig)"/>
    <path d="${rrect(13, 13, W - 26, H - 26, 9)}" fill="none" stroke="${C.inkSoft}" stroke-width="1.3" opacity=".55" filter="url(#ink)"/>
    ${cornerFlourish(17, 17, 1, 1)}${cornerFlourish(W - 17, 17, -1, 1)}${cornerFlourish(17, H - 17, 1, -1)}${cornerFlourish(W - 17, H - 17, -1, -1)}
    <path d="${rrect(3, 3, W - 6, H - 6, 16)}" fill="none" stroke="${C.ink}" stroke-width="5.5" filter="url(#ink)"/>`;
}
const vig = `<radialGradient id="vig" cx="50%" cy="45%" r="70%"><stop offset="60%" stop-color="#fff" stop-opacity="0"/><stop offset="100%" stop-color="#8a6a3c" stop-opacity=".28"/></radialGradient>`;

function index(rank, suitKey, rotate = false) {
  const s = suits[suitKey];
  const fs = rank === '10' ? 38 : 42;
  const g = `<g transform="translate(34,0)">
    <text x="0" y="58" text-anchor="middle" font-family="${font.ui}" font-weight="700" font-size="${fs}" fill="${s.text}" stroke="${C.parchment}" stroke-width="1" paint-order="stroke" letter-spacing="${rank === '10' ? -2 : 0}">${rank}</text>
    <g transform="translate(0,82)">${pip[suitKey](0.27, s)}</g></g>`;
  return rotate ? `<g transform="rotate(180 ${W / 2} ${H / 2})">${g}</g>` : g;
}

function valueCoin(v) {
  return `<g transform="translate(${W - 38},40)">
    ${wc(circ(0, 0, 17), C.gold, { w: 2.2 })}${wc(circ(-4, -5, 7), C.goldLight, { ink: false, op: 0.7 })}
    <text x="0" y="6.5" text-anchor="middle" font-family="${font.ui}" font-weight="700" font-size="${v > 9 ? 17 : 19}" fill="${C.ink}">${v}</text></g>`;
}

function ribbon(power) {
  const p = POWER[power];
  const d = 'M70,280 H180 L172,293 L180,306 H70 L78,293 Z';
  return `<g>${wc(d, p.fill, { w: 2 })}
    <g transform="translate(95,293)">${powerIcon[power](0.22)}</g>
    <text x="137" y="299.5" text-anchor="middle" font-family="${font.ui}" font-weight="700" font-size="16" letter-spacing="1.5" fill="${p.text}">${p.label}</text></g>`;
}

// face emblems — original woodland heraldry, no characters from other games
const emblem = {
  J(s) { // squire's beret with a long quill feather
    return `${wc('M-44,8 C-48,-14 -24,-30 4,-28 C30,-26 46,-12 42,6 C20,14 -22,16 -44,8Z', s.fill)}
      ${wc('M-40,4 C-20,10 20,10 40,2 C42,10 40,14 38,16 C18,22 -20,22 -40,14 Z', C.wood500)}
      ${wc('M10,-24 C24,-56 44,-70 62,-74 C54,-58 40,-38 18,-20 Z', C.parchment2, { w: 2 })}
      ${inkLine('M14,-22 C30,-46 44,-60 60,-72', 1.4, C.inkSoft)}
      ${wc(circ(-4, -26, 7), C.gold, { w: 2 })}`;
  },
  Q(s) { // a crown woven of flowers and leaves
    const flowers = [-36, -18, 0, 18, 36].map((x, i) => {
      const y = i % 2 ? -14 : -22;
      const petals = [0, 72, 144, 216, 288].map(a => {
        const r = (a * Math.PI) / 180; const px = x + Math.cos(r) * 7, py = y + Math.sin(r) * 7;
        return wc(circ(px, py, 6), i === 2 ? s.light : C.parchment, { w: 1.4 });
      }).join('');
      return petals + wc(circ(x, y, 4.5), C.gold, { w: 1.3 });
    }).join('');
    return `${wc('M-46,8 C-30,18 30,18 46,8 C46,-2 30,4 0,4 C-30,4 -46,-2 -46,8Z', C.leaf)}
      ${[-40, -24, -8, 8, 24, 40].map((x, i) => wc(`M${x},4 C${x - 6},-6 ${x + 2},-12 ${x + 8},-8 C${x + 8},0 ${x + 4},4 ${x},4Z`, i % 2 ? '#86a24a' : C.leaf, { w: 1.3 })).join('')}
      ${flowers}`;
  },
  K(s) { // an oak crown tipped with acorns — King carries NO power
    const tips = [-34, -17, 0, 17, 34].map((x, i) => {
      const y = i % 2 ? -18 : -30;
      return `<g transform="translate(${x},${y}) scale(.22)">${pip.acorn(1)}</g>`;
    }).join('');
    return `${wc('M-44,20 L-40,-14 L-26,0 L-17,-12 L-8,2 L0,-18 L8,2 L17,-12 L26,0 L40,-14 L44,20 Z', C.gold, { w: 2.4 })}
      ${wc('M-46,14 H46 V26 H-46 Z', C.wood500, { w: 2 })}
      ${[-30, -10, 10, 30].map(x => wc(circ(x, 20, 3.4), s.fill, { w: 1.2 })).join('')}
      ${wc('M-36,10 C-30,-4 -26,-6 -22,-2 L-24,10Z', C.goldLight, { ink: false, op: 0.7 })}${tips}`;
  },
};

function faceArt(rank, suitKey) {
  const s = suits[suitKey];
  return `<g transform="translate(125,168)">
    ${wc(ell(0, 0, 68, 88), C.parchment2, { w: 2.4 })}
    ${wc(ell(0, 0, 60, 80), s.light, { ink: false, op: 0.22 })}
    <path d="${ell(0, 0, 60, 80)}" fill="none" stroke="${C.inkSoft}" stroke-width="1.1" stroke-dasharray="2 5" opacity=".6"/>
    <g transform="translate(0,-6) scale(1.3)">${emblem[rank](s)}</g>
    <g transform="translate(0,56)">${pip[suitKey](0.36, s)}</g>
  </g>`;
}

function aceArt(suitKey) {
  const s = suits[suitKey];
  const wreath = Array.from({ length: 14 }, (_, i) => {
    const a = (i / 14) * Math.PI * 2; const x = 125 + Math.cos(a) * 66, y = 164 + Math.sin(a) * 66;
    return wc(`M0,-9 C6,-4 6,4 0,9 C-6,4 -6,-4 0,-9Z`, i % 2 ? C.sage300 : C.sage500, { w: 1.2, transform: `translate(${x},${y}) rotate(${(a * 180) / Math.PI + 90})` });
  }).join('');
  return `${wreath}<g transform="translate(125,164)">${pip[suitKey](1.05, s)}</g>`;
}

export function cardFront(rankObj, suitKey, seed = 1) {
  const { r, value, power } = rankObj;
  let art;
  if (r === 'A') art = aceArt(suitKey);
  else if ('JQK'.includes(r)) art = faceArt(r, suitKey);
  else art = layout[+r].map(([x, y]) => `<g transform="translate(${x},${y})">${pip[suitKey](pipScale(+r), suits[suitKey])}</g>`).join('');
  const body = `${cardBase(seed)}${art}${index(r, suitKey)}${index(r, suitKey, true)}${['A', 'J', 'Q', 'K'].includes(r) ? valueCoin(value) : ''}${power ? ribbon(power) : ''}`;
  return svgDoc(W, H, body, { seed, extraDefs: vig });
}

// ---------- card backs ----------
const BACKS = {
  bark: { field: '#6b4a32', field2: '#3e2a1c', line: '#22160d', motif: '#9a7250', motif2: '#c9a675', accent: '#e2c48e' },
  sage: { field: C.sage500, field2: C.sage700, line: '#2e3a2a', motif: C.sage300, motif2: C.sage100, accent: C.parchment2 },
  dusk: { field: '#3d5148', field2: '#25342e', line: '#141c18', motif: '#6f8a6e', motif2: '#c9a75e', accent: '#e0c27a' },
};

export function cardBack(variant = 'sage', seed = 3) {
  const p = BACKS[variant];
  const half = `
    ${wc('M0,-96 C14,-80 24,-60 26,-40 C40,-46 56,-40 60,-26 C50,-28 40,-24 36,-14 C52,-8 60,8 54,22 C46,14 36,12 28,16 C30,40 18,70 0,96 Z', p.motif, { w: 2 })}
    ${inkLine('M10,-60 C24,-56 30,-48 32,-38 M14,-28 C30,-30 44,-22 48,-12 M18,6 C30,4 40,10 44,18 M8,40 C20,40 26,50 26,58', 1.3, p.line)}
    ${inkLine('M58,-70 C74,-70 82,-56 76,-46 C70,-38 60,-44 64,-52', 1.6, p.line)}
    ${inkLine('M60,58 C76,60 82,74 74,82 C66,88 58,80 64,74', 1.6, p.line)}
    ${wc('M66,-6 C76,-12 86,-6 84,4 C76,10 66,6 66,-6Z', p.motif2, { w: 1.3 })}`;
  const corner = `${wc('M0,0 L36,0 C24,6 6,24 0,36 Z', p.motif2, { w: 1.5 })}${inkLine('M8,8 C14,4 20,4 24,6 M8,8 C4,14 4,20 6,24', 1.1, p.line)}`;
  const body = `
    <path d="${rrect(3, 3, W - 6, H - 6, 16)}" fill="${p.field}" filter="url(#paper)"/>
    <path d="${rrect(3, 3, W - 6, H - 6, 16)}" fill="url(#backVig)"/>
    <path d="${rrect(15, 15, W - 30, H - 30, 8)}" fill="none" stroke="${p.line}" stroke-width="2.4" filter="url(#ink)"/>
    <path d="${rrect(21, 21, W - 42, H - 42, 5)}" fill="none" stroke="${p.motif2}" stroke-width="1.2" opacity=".7"/>
    <g transform="translate(21,21)">${corner}</g><g transform="translate(${W - 21},21) scale(-1,1)">${corner}</g>
    <g transform="translate(21,${H - 21}) scale(1,-1)">${corner}</g><g transform="translate(${W - 21},${H - 21}) scale(-1,-1)">${corner}</g>
    <g transform="translate(125,175)">
      ${wc(ell(0, 0, 82, 118), p.field2, { w: 2, op: 0.55 })}
      <g>${half}</g><g transform="scale(-1,1)">${half}</g>
      ${wc('M0,-70 C10,-50 12,-20 8,10 C6,30 4,46 0,62 C-4,46 -6,30 -8,10 C-12,-20 -10,-50 0,-70Z', p.accent, { w: 1.8 })}
      ${inkLine('M0,-62 L0,58', 1.3, p.line)}
      ${[-36, -16, 4, 24].map(y => inkLine(`M0,${y} C-5,${y - 5} -7,${y - 10} -6,${y - 14} M0,${y} C5,${y - 5} 7,${y - 10} 6,${y - 14}`, 1.1, p.line)).join('')}
      ${wc(circ(0, -96, 7), p.motif2, { w: 1.5 })}${wc(circ(0, 102, 7), p.motif2, { w: 1.5 })}
    </g>
    <path d="${rrect(3, 3, W - 6, H - 6, 16)}" fill="none" stroke="${C.ink}" stroke-width="5.5" filter="url(#ink)"/>`;
  const defs = `<radialGradient id="backVig" cx="50%" cy="48%" r="70%"><stop offset="55%" stop-color="#fff" stop-opacity=".08"/><stop offset="100%" stop-color="#0e140c" stop-opacity=".45"/></radialGradient>`;
  return svgDoc(W, H, body, { seed, extraDefs: defs });
}

export function cardSlot() { // empty hand position (after a successful match)
  const body = `<path d="${rrect(6, 6, W - 12, H - 12, 14)}" fill="#2b2620" fill-opacity=".18" stroke="${C.parchment2}" stroke-opacity=".7" stroke-width="3" stroke-dasharray="10 9" filter="url(#ink)"/>
    <g transform="translate(125,175)" opacity=".45">${pip.leaf(0.6, { fill: C.sage300, light: C.sage100 })}</g>`;
  return svgDoc(W, H, body, { seed: 9 });
}

export const deck = () => {
  const out = [];
  let seed = 20;
  for (const suitKey of Object.keys(suits)) for (const rk of ranks) out.push({ id: `${rk.r}-${suitKey}`, svg: cardFront(rk, suitKey, seed++) });
  return out;
};

// ---------- style B: one large rank emblem (matches the supplied concept sheets) ----------
const maple = 'M0,-46 L8,-24 L24,-34 L20,-12 L42,-14 L28,2 L38,10 L14,12 L18,30 L4,20 L2,40 L-2,40 L-4,20 L-18,30 L-14,12 L-38,10 L-28,2 L-42,-14 L-20,-12 L-24,-34 L-8,-24 Z';
const rankArt = {
  A: () => pip.leaf(1.35, { fill: '#7f9a46', light: '#c2d27a' }),
  2: () => pip.leaf(1.35, { fill: '#5d7a35', light: '#a3b85e' }),
  3: () => `${inkLine('M0,52 C2,20 -2,-10 4,-48', 3)}${[[-1, 30, -1], [1, 8, 1], [-1, -12, -1], [1, -30, 1]].map(([sd, y]) =>
      wc(`M0,${y} C${sd * 10},${y - 18} ${sd * 30},${y - 20} ${sd * 38},${y - 12} C${sd * 30},${y + 2} ${sd * 12},${y + 4} 0,${y}Z`, sd > 0 ? '#86a24a' : C.leaf, { w: 2 })).join('')}
      ${wc('M4,-48 C-6,-60 -2,-72 6,-76 C14,-66 12,-56 4,-48Z', '#a3b85e', { w: 2 })}`,
  4: () => `${wc('M0,-50 C14,-46 10,-34 20,-30 C34,-30 30,-16 22,-10 C36,-4 32,10 20,12 C28,24 18,34 6,28 L4,48 L-4,48 L-6,28 C-18,34 -28,24 -20,12 C-32,10 -36,-4 -22,-10 C-30,-16 -34,-30 -20,-30 C-10,-34 -14,-46 0,-50Z', '#6f8a3e')}${inkLine('M0,46 L0,-40 M0,-18 L-14,-26 M0,-18 L14,-26 M0,4 L-16,-2 M0,4 L16,-2', 2)}
      <g transform="translate(26,40) scale(.36)">${pip.acorn(1)}</g>`,
  5: () => `${inkLine('M0,54 C4,20 -4,-20 6,-56', 3)}${Array.from({ length: 7 }, (_, i) => { const y = 40 - i * 14, l = 34 - i * 4;
      return wc(`M${i * 0.6},${y} C-${l * 0.6},${y - 4} -${l},${y - 10} -${l},${y - 14} C-${l * 0.5},${y - 14} -6,${y - 8} ${i * 0.6},${y}Z`, '#5d7a35', { w: 1.6 }) +
        wc(`M${i * 0.6},${y} C${l * 0.6},${y - 4} ${l},${y - 10} ${l},${y - 14} C${l * 0.5},${y - 14} 6,${y - 8} ${i * 0.6},${y}Z`, '#7f9a46', { w: 1.6 }); }).join('')}`,
  6: () => `${inkLine('M0,52 C0,30 -2,10 0,-4', 3)}${[0, 120, 240].map(a => `<g transform="rotate(${a} 0 -16)">${wc('M0,-16 C-22,-30 -22,-58 0,-50 C22,-58 22,-30 0,-16Z', a ? '#7f9a46' : C.leaf, { w: 2.2 })}${inkLine('M0,-18 L0,-46', 1.4)}</g>`).join('')}`,
  7: () => pip.berry(1.3),
  8: () => `<g transform="translate(-14,-6)">${pip.berry(0.95)}</g><g transform="translate(18,12)">${pip.berry(0.95)}</g>`,
  9: () => `${wc(maple, '#b5493a', { w: 2.6, transform: 'scale(1.25)' })}${inkLine('M0,48 L0,-40 M0,-6 L-28,-14 M0,-6 L28,-14 M0,10 L-22,26 M0,10 L22,26', 2)}`,
  10: () => `${wc(maple, '#d3a24a', { w: 2.6, transform: 'scale(1.25)' })}${wc(maple, '#f0cd7c', { ink: false, op: 0.4, transform: 'translate(-6,-6) scale(.7)' })}${inkLine('M0,48 L0,-40 M0,-6 L-28,-14 M0,-6 L28,-14 M0,10 L-22,26 M0,10 L22,26', 2)}`,
  J: () => powerIcon.swap(1.25),
  Q: () => `${powerIcon.swap(1.25)}${wc(circ(0, 0, 8), C.gold, { w: 1.8 })}`,
  K: () => `${wc('M-48,30 L-44,-18 L-26,2 L-14,-26 L0,-2 L14,-26 L26,2 L44,-18 L48,30 Z', C.gold, { w: 2.8 })}
      ${wc('M-50,24 H50 V38 H-50 Z', C.wood500, { w: 2.4 })}${[-30, 0, 30].map(x => wc(circ(x, 31, 4.5), C.toadstool, { w: 1.4 })).join('')}
      ${wc('M-38,22 C-34,4 -30,0 -26,6 L-28,22Z', C.goldLight, { ink: false, op: 0.7 })}
      ${[[-44, -20], [-14, -28], [14, -28], [44, -20]].map(([x, y]) => wc(circ(x, y, 5), C.goldLight, { w: 1.6 })).join('')}`,
};
export function cardFrontEmblem(rankObj, suitKey, seed = 1) {
  const { r, value, power } = rankObj;
  const glow = `<path d="${ell(125, 170, 74, 84)}" fill="${suits[suitKey].light}" opacity=".12" filter="url(#wc)"/>`;
  const centre = 'JQK'.includes(r) ? `<g transform="scale(1.15)">${emblem[r](suits[suitKey])}</g><g transform="translate(0,66)">${pip[suitKey](0.34, suits[suitKey])}</g>`
    : pip[suitKey](r === 'A' ? 1.3 : 1.05, suits[suitKey]);
  const art = `${glow}<g transform="translate(125,${power ? 166 : 176})">${centre}</g>`;
  const body = `${cardBase(seed)}${art}${index(r, suitKey)}${index(r, suitKey, true)}${['A', 'J', 'Q', 'K'].includes(r) ? valueCoin(value) : ''}${power ? ribbon(power) : ''}`;
  return svgDoc(W, H, body, { seed, extraDefs: vig });
}

// ---------- style C: phone face — big single corner index, icon-only power chip; readable down to ~52px wide ----------
const CHIP = { peek: C.sage300, spy: '#e3c47e', swap: '#d6b28c' };
export function cardFrontPhone(rankObj, suitKey, seed = 1) {
  const { r, value, power } = rankObj;
  const s = suits[suitKey];
  const idx = `<text x="${r === '10' ? 22 : 26}" y="92" font-family="${font.ui}" font-weight="700" font-size="${r === '10' ? 76 : 88}" letter-spacing="${r === '10' ? -5 : 0}"
      fill="${s.text}" stroke="${C.parchment}" stroke-width="3" paint-order="stroke">${r}</text>
    <g transform="translate(${r === '10' ? 62 : 52},128)">${pip[suitKey](0.42, s)}</g>`;
  const coin = ['A', 'J', 'Q', 'K'].includes(r) ? `<g transform="translate(${W - 50},52)">
      ${wc(circ(0, 0, 27), C.gold, { w: 2.8 })}${wc(ell(-13, -12, 6, 4), C.goldLight, { ink: false, op: 0.8 })}
      <text x="0" y="10" text-anchor="middle" font-family="${font.ui}" font-weight="700" font-size="${value > 9 ? 27 : 30}" fill="${C.ink}">${value}</text></g>` : '';
  const face = 'JQK'.includes(r);
  // number powers (6-9) sit top-right; face cards keep their value coin there
  const chip = !power ? '' : face
    ? `<g transform="translate(${W - 54},${H - 54})">${wc(circ(0, 0, 34), CHIP[power], { w: 3 })}<g>${powerIcon[power](0.46)}</g></g>`
    : `<g transform="translate(${W - 50},54)">${wc(circ(0, 0, 31), CHIP[power], { w: 3 })}<g>${powerIcon[power](0.42)}</g></g>`;
  let art;
  if (r === 'A') art = `<path d="${ell(142, 212, 70, 76)}" fill="${s.light}" opacity=".18" filter="url(#wc)"/><g transform="translate(142,212)">${pip[suitKey](1.25, s)}</g>`;
  else if (face) art = `<path d="${ell(138, 208, 72, 80)}" fill="${s.light}" opacity=".16" filter="url(#wc)"/>
      <g transform="translate(138,196) scale(1.1)">${emblem[r](s)}</g><g transform="translate(138,262)">${pip[suitKey](0.36, s)}</g>`;
  else art = layout[+r].map(([x, y]) => `<g transform="translate(${150 + (x - 125) * 1.2},${215 + (y - 163) * 0.95})">${pip[suitKey](pipScale(+r), s)}</g>`).join('');
  const body = `${cardBase(seed)}${art}${idx}${coin}${chip}`;
  return svgDoc(W, H, body, { seed, extraDefs: vig });
}

// ---------- Joker: woodland jester's cap with acorn bells. Two colourways like a standard deck. ----------
const JOKER = {
  dusk:  { a: '#5b4a8c', b: '#b0443a', band: C.gold, glow: '#cfc4f0', name: 'Dusk Joker' },
  grove: { a: '#6f8a3e', b: '#d3a24a', band: '#8f6240', glow: '#e7f0c0', name: 'Grove Joker' },
};
export function jesterCap(s = 1, p = JOKER.dusk) {
  const bell = (x, y) => `<g transform="translate(${x},${y}) scale(.3)">${pip.acorn(1)}</g>`;
  return `<g transform="scale(${s})">
    ${wc('M-46,18 C-50,-10 -66,-34 -84,-40 C-62,-46 -40,-34 -28,-16 C-26,-44 -14,-66 0,-74 C14,-66 26,-44 28,-16 C40,-34 62,-46 84,-40 C66,-34 50,-10 46,18 Z', p.a, { w: 3 })}
    ${wc('M-28,-16 C-26,-44 -14,-66 0,-74 C14,-66 26,-44 28,-16 C14,-4 -14,-4 -28,-16Z', p.b, { w: 2.6 })}
    ${wc('M-36,-4 C-40,-20 -50,-30 -62,-36 C-48,-32 -38,-22 -32,-10Z', '#fff', { ink: false, op: 0.25 })}
    ${wc('M-50,12 C-20,24 20,24 50,12 L52,30 C20,42 -20,42 -52,30 Z', p.band, { w: 2.6 })}
    ${[-34, -12, 12, 34].map(x => wc(circ(x, 25, 4.2), p.glow, { w: 1.3 })).join('')}
    ${bell(-86, -32)}${bell(0, -80)}${bell(86, -32)}
    <g transform="translate(-58,26) rotate(-30) scale(.26)">${pip.leaf(1)}</g><g transform="translate(58,26) rotate(30) scale(.26)">${pip.leaf(1, { fill: '#86a24a', light: C.leafLight })}</g></g>`;
}
const star = (x, y, r, f = C.goldLight) => `<path d="M${x},${y - r} L${x + r * .3},${y - r * .3} L${x + r},${y} L${x + r * .3},${y + r * .3} L${x},${y + r} L${x - r * .3},${y + r * .3} L${x - r},${y} L${x - r * .3},${y - r * .3}Z" fill="${f}" stroke="${C.ink}" stroke-width="1.6" stroke-linejoin="round"/>`;
export function jokerFront(variant = 'dusk', value = 0, seed = 7) {
  const p = JOKER[variant];
  const v = value < 0 ? `−${-value}` : `${value}`;
  const corner = `<g transform="translate(52,62)">${jesterCap(0.38, p)}</g>`;
  const coin = `<g transform="translate(${W - 50},52)">${wc(circ(0, 0, 27), C.gold, { w: 2.8 })}${wc(ell(-13, -12, 6, 4), C.goldLight, { ink: false, op: 0.8 })}
    <text x="0" y="10" text-anchor="middle" font-family="${font.ui}" font-weight="700" font-size="${v.length > 1 ? 25 : 30}" fill="${C.ink}">${v}</text></g>`;
  const art = `<path d="${ell(125, 196, 84, 90)}" fill="${p.glow}" opacity=".35" filter="url(#wc)"/>
    ${star(56, 150, 9)}${star(196, 136, 7)}${star(70, 262, 6)}${star(188, 250, 10)}${star(126, 112, 5)}
    <g transform="translate(125,200)">${jesterCap(1.15, p)}</g>`;
  const banner = `<g>${wc('M58,292 H192 L184,305 L192,318 H58 L66,305 Z', p.band === C.gold ? C.parchment2 : '#ead9b8', { w: 2.2 })}
    <text x="125" y="311.5" text-anchor="middle" font-family="${font.display}" font-size="21" letter-spacing="3" fill="${C.ink}">JOKER</text></g>`;
  return svgDoc(W, H, `${cardBase(seed)}${art}${corner}${coin}${banner}`, { seed, extraDefs: vig });
}
