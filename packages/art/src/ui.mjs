import { color as C, font } from './tokens.mjs';
import { wc, inkLine, circ, ell, rrect, chamfer, pip, powerIcon, svgDoc } from './lib.mjs';

// ---------- logo ----------
export function logo() {
  const W = 640, H = 300;
  const grapes = (x, y, s) => `<g transform="translate(${x},${y}) scale(${s})">${pip.berry(1)}</g>`;
  const leaf = (x, y, r, s, f = C.leaf) => `<g transform="translate(${x},${y}) rotate(${r}) scale(${s})">${pip.leaf(1, { fill: f, light: C.leafLight })}</g>`;
  const word = (dx, dy, fill, stroke, sw, extra = '') =>
    `<text x="${320 + dx}" y="${168 + dy}" text-anchor="middle" font-family="${font.display}" font-size="150" letter-spacing="2" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round" paint-order="stroke" ${extra}>COUNT</text>`;
  const body = `
    <linearGradient id="woodG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b98a5e"/><stop offset=".55" stop-color="${C.wood500}"/><stop offset="1" stop-color="${C.wood700}"/></linearGradient>
    ${word(0, 8, C.wood900, C.wood900, 22)}
    ${word(0, 0, 'url(#woodG)', C.ink, 9, 'filter="url(#ink)"')}
    ${word(-2, -3, 'none', '#e8c79a', 1.4, 'opacity=".7"')}
    ${leaf(92, 64, -30, 0.5)}${leaf(130, 44, 20, 0.42, '#86a24a')}${grapes(104, 82, 0.55)}
    ${leaf(548, 54, 25, 0.48)}${leaf(586, 80, 70, 0.38, '#86a24a')}${grapes(566, 72, 0.45)}
    ${inkLine('M70,80 C90,50 130,36 170,40 M520,40 C556,32 590,50 604,84', 2.2, C.wood700)}
    ${wc('M150,212 H490 L470,232 L490,252 H150 L170,232 Z', C.parchment, { w: 2.6 })}
    ${wc('M120,206 H170 L166,232 L170,258 H120 L136,232 Z', C.parchment2, { w: 2.2 })}
    ${wc('M520,206 H470 L474,232 L470,258 H520 L504,232 Z', C.parchment2, { w: 2.2 })}
    <text x="320" y="241" text-anchor="middle" font-family="${font.ui}" font-weight="700" font-size="24" letter-spacing="5" fill="${C.wood900}">A CARD GAME</text>`;
  return svgDoc(W, H, body, { seed: 60 });
}

// ---------- 9-slice frames for CSS border-image ----------
// Each is 120x72, chamfer 14, designed for `border-image: url(..) 24 fill / 24px stretch`.
const FRAMES = {
  'btn-parchment': { fill: C.parchment, inner: C.parchmentShade, edge: C.ink, hi: '#fffaf0' },
  'btn-sage':      { fill: C.sage500, inner: C.sage700, edge: C.ink, hi: C.sage100 },
  'btn-wood':      { fill: C.wood500, inner: C.wood700, edge: C.ink, hi: C.wood300 },
  'btn-danger':    { fill: '#b45a48', inner: '#7a3328', edge: C.ink, hi: '#e49a84' },
  'btn-slate':     { fill: '#5e6457', inner: '#454a40', edge: C.ink, hi: '#8c9282' },
  'btn-blue':      { fill: '#4f6488', inner: '#36466a', edge: C.ink, hi: '#8fa2c4' },
  'btn-disabled':  { fill: '#8f9488', inner: '#6b7066', edge: '#3a3d36', hi: '#b6baae' },
  'panel-slate':   { fill: C.slate800, inner: C.slate700, edge: C.ink, hi: '#5a6052' },
  'panel-parchment': { fill: C.parchment, inner: C.parchmentShade, edge: C.wood700, hi: '#fffaf0' },
};
export const frameNames = Object.keys(FRAMES);
export function frame(name, seed = 70) {
  const f = FRAMES[name]; const W = 120, H = 72;
  const body = `
    <path d="${chamfer(3, 5, W - 6, H - 8, 14)}" fill="${C.ink}" opacity=".55"/>
    <path d="${chamfer(3, 2, W - 6, H - 8, 14)}" fill="${f.fill}" filter="url(#paper)"/>
    <path d="${chamfer(9, 8, W - 18, H - 20, 10)}" fill="none" stroke="${f.inner}" stroke-width="2.2"/>
    <path d="${chamfer(11, 10, W - 22, H - 24, 9)}" fill="none" stroke="${f.hi}" stroke-width="1" opacity=".6"/>
    <path d="${chamfer(3, 2, W - 6, H - 8, 14)}" fill="none" stroke="${f.edge}" stroke-width="3.4" filter="url(#ink)"/>`;
  return svgDoc(W, H, body, { seed });
}

// seat plate behind each player's name & cards (dark slate with vine corners)
export function seatPlate() {
  const W = 420, H = 160;
  const vine = (x, y, sx) => `<g transform="translate(${x},${y}) scale(${sx},1)">
    ${inkLine('M0,0 C10,-14 26,-18 40,-12', 2, C.wood700)}
    ${wc('M14,-10 C18,-24 30,-26 34,-18 C28,-12 20,-8 14,-10Z', C.leaf, { w: 1.4 })}
    ${wc('M30,-14 C40,-26 52,-22 52,-14 C46,-10 38,-10 30,-14Z', '#86a24a', { w: 1.4 })}
    ${wc(circ(4, 2, 5), C.grape, { w: 1.2 })}${wc(circ(12, 6, 5), C.grape, { w: 1.2 })}</g>`;
  const body = `
    <path d="${chamfer(4, 8, W - 8, H - 12, 18)}" fill="${C.ink}" opacity=".5"/>
    <path d="${chamfer(4, 4, W - 8, H - 12, 18)}" fill="${C.slate800}" filter="url(#paper)"/>
    <path d="${chamfer(12, 12, W - 24, H - 28, 12)}" fill="none" stroke="${C.wood300}" stroke-width="1.6" opacity=".55"/>
    <path d="${chamfer(4, 4, W - 8, H - 12, 18)}" fill="none" stroke="${C.ink}" stroke-width="3.4" filter="url(#ink)"/>
    ${vine(18, 20, 1)}${vine(W - 18, H - 12, -1)}`;
  return svgDoc(W, H, body, { seed: 80 });
}

// ---------- props ----------
export function lantern(lit = true) {
  const W = 120, H = 200;
  const body = `
    ${lit ? `<circle cx="60" cy="120" r="54" fill="${C.lanternGlow}" opacity=".5" filter="url(#glow)"/>` : ''}
    ${inkLine('M60,0 L60,30', 2.4, C.wood900)}
    ${wc(circ(60, 36, 8), 'none', { w: 3 })}
    ${wc('M36,56 H84 L76,44 H44 Z', C.wood700, { w: 2.4 })}
    ${wc('M40,58 C34,90 34,140 44,168 H76 C86,140 86,90 80,58 Z', lit ? C.lantern : '#c7bfa6', { w: 2.4 })}
    ${lit ? wc(ell(60, 118, 12, 22), '#fff3c8', { ink: false, op: 0.9 }) + wc('M60,100 C66,110 66,124 60,132 C54,124 54,110 60,100Z', '#ffa630', { w: 1.2 }) : ''}
    ${inkLine('M50,60 C46,92 46,138 52,166 M70,60 C74,92 74,138 68,166 M38,112 H82', 1.8, C.wood900)}
    ${wc('M34,166 H86 L80,182 H40 Z', C.wood700, { w: 2.4 })}
    ${wc('M84,56 C96,52 104,58 102,66 C94,68 88,64 84,56Z', C.leaf, { w: 1.4 })}`;
  return svgDoc(W, H, body, { seed: 90 });
}

export function vineCorner() {
  const W = 220, H = 220;
  const leaves = [[30, 40, -30, 0.32], [70, 22, 10, 0.28], [24, 92, -70, 0.3], [116, 30, 40, 0.24], [40, 140, -90, 0.22], [150, 18, 60, 0.2]]
    .map(([x, y, r, s], i) => `<g transform="translate(${x},${y}) rotate(${r}) scale(${s})">${pip.leaf(1, i % 2 ? { fill: '#86a24a', light: C.leafLight } : undefined)}</g>`).join('');
  const body = `${inkLine('M6,200 C10,120 40,60 110,30 C140,18 180,14 214,8', 5, C.wood700)}
    ${inkLine('M30,110 C50,90 60,76 64,56 M90,40 C110,46 128,60 136,80', 2.4, C.wood700)}
    ${leaves}<g transform="translate(140,84) scale(.42)">${pip.berry(1)}</g><g transform="translate(58,62) scale(.32)">${pip.berry(1)}</g>`;
  return svgDoc(W, H, body, { seed: 95 });
}

// ---------- icon set (48x48, ink + wash, readable at 20px) ----------
const I = {
  settings: () => {
    const teeth = Array.from({ length: 8 }, (_, i) => { const a = i * 45; return `<rect x="21" y="2" width="6" height="10" rx="1.5" transform="rotate(${a} 24 24)"/>`; }).join('');
    return `<g fill="${C.sage300}" stroke="${C.ink}" stroke-width="2">${teeth}</g>${wc(circ(24, 24, 14), C.sage300, { w: 2.4 })}${wc(circ(24, 24, 5.5), C.parchment, { w: 2 })}`;
  },
  leave: () => `${wc('M10,6 H30 V42 H10 Z', C.wood500, { w: 2.4 })}${wc(circ(25, 25, 2), C.gold, { ink: false })}${inkLine('M30,24 H44 M38,17 L45,24 L38,31', 3)}`,
  chat: () => `${wc('M6,10 C6,7 8,5 11,5 H37 C40,5 42,7 42,10 V28 C42,31 40,33 37,33 H20 L11,42 L13,33 H11 C8,33 6,31 6,28 Z', C.parchment, { w: 2.4 })}${inkLine('M14,16 H34 M14,23 H28', 2.2, C.inkSoft)}`,
  history: () => `${wc('M10,4 H34 C38,4 40,8 38,12 H14 V40 C14,44 10,44 10,40 Z', C.parchment2, { w: 2.2 })}${wc('M14,12 H40 V40 C40,44 36,44 34,44 H12 C14,44 14,42 14,40Z', C.parchment, { w: 2.2 })}${inkLine('M20,20 H34 M20,27 H34 M20,34 H30', 1.8, C.inkSoft)}`,
  emoji: () => `${wc(circ(24, 24, 18), C.goldLight, { w: 2.4 })}${wc(circ(18, 20, 2.4), C.ink, { ink: false })}${wc(circ(30, 20, 2.4), C.ink, { ink: false })}${inkLine('M16,28 Q24,36 32,28', 2.4)}`,
  send: () => `${wc('M4,22 L44,6 L34,42 L24,28 Z', C.sage300, { w: 2.4 })}${inkLine('M24,28 L44,6', 2)}`,
  menu: () => `${inkLine('M8,13 H40 M8,24 H40 M8,35 H40', 3.6)}`,
  deck: () => `${wc(rrect(12, 14, 26, 30, 4), C.sage700, { w: 2 })}${wc(rrect(9, 9, 26, 30, 4), C.sage500, { w: 2 })}${wc(rrect(6, 4, 26, 30, 4), C.sage300, { w: 2.2 })}${inkLine('M19,12 L19,26 M15,16 L19,12 L23,16', 1.6, C.sage900)}`,
  count: () => `<g transform="translate(24,25) scale(.42)">${pip.leaf(1, { fill: C.sage500, light: C.sage100 })}</g>`,
  sound: () => `${wc('M6,18 H14 L26,8 V40 L14,30 H6 Z', C.wood300, { w: 2.4 })}${inkLine('M32,16 Q38,24 32,32 M37,11 Q46,24 37,37', 2.4)}`,
  mute: () => `${wc('M6,18 H14 L26,8 V40 L14,30 H6 Z', C.wood300, { w: 2.4 })}${inkLine('M32,18 L44,30 M44,18 L32,30', 2.6, C.danger)}`,
  help: () => `${wc(circ(24, 24, 18), C.parchment, { w: 2.4 })}<text x="24" y="32" text-anchor="middle" font-family="${font.ui}" font-weight="700" font-size="24" fill="${C.ink}">?</text>`,
  crown: () => `${wc('M6,36 L8,14 L17,24 L24,8 L31,24 L40,14 L42,36 Z', C.gold, { w: 2.4 })}${wc('M6,34 H42 V40 H6 Z', C.wood500, { w: 2 })}`,
  ready: () => `${wc(circ(24, 24, 18), C.leafLight, { w: 2.4 })}${inkLine('M15,24 L22,31 L34,17', 3.6)}`,
  timer: () => `${wc('M12,4 H36 V8 C36,18 28,20 28,24 C28,28 36,30 36,40 V44 H12 V40 C12,30 20,28 20,24 C20,20 12,18 12,8 Z', C.parchment, { w: 2.2 })}${wc('M16,40 C16,34 22,32 24,30 C26,32 32,34 32,40 Z', C.gold, { ink: false })}${wc('M17,10 H31 C29,15 25,17 24,19 C23,17 19,15 17,10Z', C.gold, { ink: false })}`,
  link: () => `${wc(rrect(4, 16, 22, 16, 8), 'none', { w: 3.4 })}${wc(rrect(22, 16, 22, 16, 8), 'none', { w: 3.4 })}${inkLine('M16,24 H32', 3.4)}`,
  copy: () => `${wc(rrect(14, 12, 24, 30, 4), C.parchment, { w: 2.2 })}${wc(rrect(8, 6, 24, 30, 4), C.parchment2, { w: 2.2 })}`,
  profile: () => `${wc(circ(24, 17, 9), C.parchment, { w: 2.4 })}${wc(circ(15, 11, 5), C.parchment, { w: 2 })}${wc(circ(33, 11, 5), C.parchment, { w: 2 })}${wc('M8,44 C8,32 16,28 24,28 C32,28 40,32 40,44 Z', C.sage300, { w: 2.4 })}`,
  bot: () => `${wc(rrect(8, 14, 32, 26, 8), C.sage300, { w: 2.4 })}${wc(circ(18, 26, 3.4), C.ink, { ink: false })}${wc(circ(30, 26, 3.4), C.ink, { ink: false })}${inkLine('M24,14 V6 M18,34 H30', 2.4)}${wc(circ(24, 5, 3), C.gold, { w: 1.6 })}`,
  peek: () => `<g transform="translate(24,24) scale(.46)">${powerIcon.peek(1)}</g>`,
  spy: () => `<g transform="translate(24,24) scale(.5)">${powerIcon.spy(1)}</g>`,
  swap: () => `<g transform="translate(24,24) scale(.5)">${powerIcon.swap(1)}</g>`,
  close: () => `${inkLine('M12,12 L36,36 M36,12 L12,36', 4)}`,
};
export const iconNames = Object.keys(I);
export const icon = (n, seed = 100) => svgDoc(48, 48, I[n](), { seed });

// small flower + leaf sprig that decorates button/panel corners (reference sheets)
export function flowerSprig() {
  const petals = (x, y, f) => [0, 72, 144, 216, 288].map(a => { const r = a * Math.PI / 180; return wc(circ(x + Math.cos(r) * 6, y + Math.sin(r) * 6, 5.2), f, { w: 1.3 }); }).join('') + wc(circ(x, y, 3.6), C.gold, { w: 1.1 });
  const body = `${inkLine('M6,58 C14,40 26,28 46,18', 2, C.wood700)}
    <g transform="translate(14,30) rotate(-40) scale(.26)">${pip.leaf(1)}</g><g transform="translate(40,34) rotate(50) scale(.22)">${pip.leaf(1, { fill: '#86a24a', light: C.leafLight })}</g>
    ${petals(26, 18, '#e5a3a0')}${petals(48, 14, '#f2d7c8')}`;
  return svgDoc(64, 64, body, { seed: 120 });
}
