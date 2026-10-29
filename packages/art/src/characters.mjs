import { color as C } from './tokens.mjs';
import { wc, inkLine, circ, ell, svgDoc, pip } from './lib.mjs';

// All four mice share one construction (same head, eye, ear proportions) so they read as one cast.
const S = 400;

function ears({ fur, inner }, { l = [118, 128], r = [282, 128], rad = 60 } = {}) {
  const e = ([x, y], flip) => `${wc(circ(x, y, rad), fur, { w: 3 })}${wc(ell(x + (flip ? -4 : 4), y + 4, rad * 0.62, rad * 0.66), inner, { w: 1.6 })}
    ${wc(ell(x + (flip ? -14 : 14), y - 14, rad * 0.2, rad * 0.26), '#fff', { ink: false, op: 0.35 })}`;
  return e(l, false) + e(r, true);
}

function face(p, { mood = 'smile', lids = 0, brow = 0 } = {}) {
  const head = 'M200,104 C256,104 294,150 290,204 C284,258 244,302 200,308 C156,302 116,258 110,204 C106,150 144,104 200,104Z';
  const eye = (x, dir) => `
    ${wc(ell(x, 206, 14, 18), C.ink, { ink: false })}
    <path d="${circ(x + 4, 198, 5)}" fill="#fff"/><path d="${circ(x - 5, 212, 2.2)}" fill="#fff" opacity=".8"/>
    ${lids ? `<path d="M${x - 17},${190 + lids} Q${x},${183 + lids} ${x + 17},${190 + lids} L${x + 17},186 L${x - 17},186Z" fill="${p.fur}"/>${inkLine(`M${x - 16},${191 + lids} Q${x},${184 + lids} ${x + 16},${191 + lids}`, 2.4)}` : ''}
    ${inkLine(`M${x - 14 * dir},${178 - brow * dir} Q${x},${170} ${x + 14 * dir},${176 + brow * dir}`, 3)}`;
  const mouths = {
    smile: 'M186,262 Q193,270 200,262 Q207,270 214,262',
    grin: 'M180,260 Q200,284 220,260',
    smirk: 'M186,264 Q200,270 216,258',
    calm: 'M190,264 Q200,268 210,264',
  };
  return `
    ${wc(head, p.fur, { w: 3.2 })}
    ${wc('M150,140 C170,120 200,116 222,124 C190,128 166,140 150,160Z', p.furLight, { ink: false, op: 0.55 })}
    ${wc(ell(200, 262, 44, 34), p.muzzle, { ink: false, op: 0.9 })}
    ${wc(ell(150, 240, 16, 10), '#e89a8c', { ink: false, op: 0.45 })}${wc(ell(250, 240, 16, 10), '#e89a8c', { ink: false, op: 0.45 })}
    ${eye(162, 1)}${eye(238, -1)}
    ${wc('M188,240 C188,232 212,232 212,240 C212,248 204,252 200,252 C196,252 188,248 188,240Z', '#e48a86', { w: 2.4 })}
    <path d="${ell(196, 238, 4, 2.5)}" fill="#fff" opacity=".7"/>
    ${inkLine('M200,252 L200,260', 2.2)}
    ${mood === 'grin' ? wc('M182,262 Q200,282 218,262 Q200,268 182,262Z', '#7a2e2a', { w: 2.2 }) + wc('M194,266 h6 v6 h-6z', '#fff', { w: 1 }) : inkLine(mouths[mood], 2.4)}
    ${inkLine('M150,252 L104,244 M150,260 L102,264 M152,268 L110,284', 1.5, C.inkSoft)}
    ${inkLine('M250,252 L296,244 M250,260 L298,264 M248,268 L290,284', 1.5, C.inkSoft)}`;
}

const shoulders = (fill, shade) => `
  ${wc('M58,400 C60,350 100,316 150,304 C180,298 220,298 250,304 C300,316 340,350 342,400 Z', fill, { w: 3 })}
  ${wc('M70,400 C76,360 104,332 140,318 C120,350 112,380 112,400Z', shade, { ink: false, op: 0.5 })}`;

// ---------------- the cast ----------------
export const cast = {
  scout: {
    name: 'Scout', blurb: 'Quick-pawed pathfinder in a crimson hood.',
    fur: '#c99566', furLight: '#ecc79c', muzzle: '#f1dcc0', inner: '#e9a79a',
    draw(p) {
      const hood = 'M200,52 C262,52 318,104 320,190 C322,250 300,300 268,318 C262,270 284,230 282,192 C278,140 244,112 200,112 C156,112 122,140 118,192 C116,230 138,270 132,318 C100,300 78,250 80,190 C82,104 138,52 200,52Z';
      return `
        ${shoulders('#7a5a3a', '#4e3824')}
        ${wc('M120,312 C150,336 250,336 280,312 C286,330 282,346 270,354 C240,366 160,366 130,354 C118,346 114,330 120,312Z', '#a43a30', { w: 2.6 })}
        ${inkLine('M150,322 L178,358 M210,346 L232,326', 1.6, '#5e1e18')}
        ${face(p, { mood: 'smirk', brow: 6 })}
        ${wc(hood, '#b2403a', { w: 3.2 })}
        ${wc('M120,180 C126,130 160,100 200,96 C160,112 136,140 130,190Z', '#d8665a', { ink: false, op: 0.6 })}
        ${wc('M200,52 C220,24 250,10 276,14 C262,28 246,44 236,62 Z', '#b2403a', { w: 2.6 })}
        ${wc('M262,40 C292,4 330,-6 352,2 C330,22 300,42 270,58Z', C.sage300, { w: 2 })}
        ${inkLine('M268,54 C292,32 318,16 348,4', 1.4, C.inkSoft)}
        ${ears(p, { l: [112, 104], r: [288, 104], rad: 50 })}
        ${wc('M110,350 L290,330 L292,344 L112,364Z', '#6a4a2c', { w: 2 })}
        <g transform="translate(236,338) scale(.3)">${pip.acorn(1)}</g>`;
    },
  },
  seer: {
    name: 'Seer', blurb: 'Star-gazing sage who reads hidden cards.',
    fur: '#a9a8b4', furLight: '#d6d4de', muzzle: '#e8e4ea', inner: '#e3a5ae',
    draw(p) {
      const hat = 'M50,150 C90,128 140,122 200,122 C260,122 310,128 350,150 C330,166 280,170 200,170 C120,170 70,166 50,150Z';
      const cone = 'M120,140 C140,90 160,40 214,10 C246,-6 290,8 300,34 C276,24 250,30 244,52 C236,84 262,118 282,140 C250,150 150,150 120,140Z';
      const star = (x, y, s) => `<path d="M${x},${y - s} L${x + s * .3},${y - s * .3} L${x + s},${y} L${x + s * .3},${y + s * .3} L${x},${y + s} L${x - s * .3},${y + s * .3} L${x - s},${y} L${x - s * .3},${y - s * .3}Z" fill="${C.goldLight}" stroke="${C.ink}" stroke-width="1.3"/>`;
      return `
        ${shoulders('#3d4e7a', '#26304e')}
        ${inkLine('M200,304 L200,400', 2, '#1c2238')}
        ${wc('M176,316 C186,306 214,306 224,316 C220,332 180,332 176,316Z', C.gold, { w: 2 })}
        ${[[120, 360], [280, 368], [160, 388]].map(([x, y]) => star(x, y, 7)).join('')}
        ${ears(p, { l: [96, 172], r: [304, 172], rad: 58 })}
        ${face(p, { mood: 'calm', lids: 6 })}
        ${wc(circ(162, 206, 26), '#cfe3e6', { w: 3, op: 0.35 })}${wc(circ(238, 206, 26), '#cfe3e6', { w: 3, op: 0.35 })}
        ${inkLine('M188,204 Q200,196 212,204', 3)}
        ${wc(cone, '#33427a', { w: 3.2 })}
        ${wc('M150,132 C164,92 182,56 214,30 C196,62 184,96 176,134Z', '#4f62a0', { ink: false, op: 0.6 })}
        ${wc(hat, '#2c3a6c', { w: 3.2 })}
        ${wc('M124,134 C170,144 230,144 278,134 L282,120 C230,130 170,130 122,120Z', C.gold, { w: 2 })}
        ${star(182, 80, 9)}${star(238, 108, 6)}${star(214, 54, 5)}
        ${wc('M290,28 C300,22 312,26 312,36 C304,30 296,32 290,28Z', C.goldLight, { w: 1.4 })}`;
    },
  },
  guardian: {
    name: 'Guardian', blurb: 'Steadfast knight in an engraved silver helm.',
    fur: '#ece2d2', furLight: '#fffaf0', muzzle: '#fff7ea', inner: '#f0b3a8',
    draw(p) {
      const helm = 'M200,70 C268,70 314,118 316,186 L300,196 C296,150 262,122 200,122 C138,122 104,150 100,196 L84,186 C86,118 132,70 200,70Z';
      const cheek = side => side < 0
        ? 'M84,186 L100,196 C104,236 122,262 140,276 C120,286 96,270 88,246 C82,226 80,206 84,186Z'
        : 'M316,186 L300,196 C296,236 278,262 260,276 C280,286 304,270 312,246 C318,226 320,206 316,186Z';
      const swirl = (x, y, s) => inkLine(`M${x},${y} c${4 * s},${-6 * s} ${12 * s},${-6 * s} ${14 * s},${0} c${2 * s},${6 * s} ${-4 * s},${10 * s} ${-9 * s},${7 * s} c${-4 * s},${-3 * s} ${-2 * s},${-8 * s} ${2 * s},${-8 * s}`, 1.8, '#5a6570');
      return `
        ${shoulders('#7f8f6e', '#56654b')}
        ${wc('M92,330 C110,304 150,300 160,316 C150,344 120,356 92,352 C84,346 84,338 92,330Z', '#b9c1c8', { w: 2.6 })}
        ${wc('M308,330 C290,304 250,300 240,316 C250,344 280,356 308,352 C316,346 316,338 308,330Z', '#b9c1c8', { w: 2.6 })}
        ${wc(circ(200, 322, 13), C.gold, { w: 2.2 })}${wc(circ(196, 318, 4), C.goldLight, { ink: false })}
        ${face(p, { mood: 'smile', brow: -2 })}
        ${wc(helm, '#c6cdd3', { w: 3.4 })}${wc(cheek(-1), '#bcc4cb', { w: 3 })}${wc(cheek(1), '#bcc4cb', { w: 3 })}
        ${wc('M130,104 C150,86 176,78 200,78 C170,90 148,104 138,126Z', '#f4f7f9', { ink: false, op: 0.7 })}
        ${swirl(140, 108, 1.4)}${swirl(236, 100, 1.4)}${swirl(186, 92, 1)}${swirl(98, 222, 1)}${swirl(284, 222, 1)}
        ${inkLine('M200,70 L200,122', 2.4, '#5a6570')}
        ${[[120, 150], [280, 150], [104, 186], [296, 186]].map(([x, y]) => wc(circ(x, y, 4), '#8a949c', { w: 1.2 })).join('')}
        ${ears(p, { l: [100, 112], r: [300, 112], rad: 50 })}
        ${wc('M200,72 C190,44 196,18 214,4 C214,28 226,40 222,64 Z', C.sage500, { w: 2.4 })}
        ${wc('M204,70 C214,44 236,32 256,32 C246,48 232,62 210,74Z', C.sage300, { w: 2 })}`;
    },
  },
  trickster: {
    name: 'Trickster', blurb: 'Grinning rogue with grape-bell cap and leaf mask.',
    fur: '#8c5a3c', furLight: '#b98460', muzzle: '#e3c3a2', inner: '#e3998e',
    draw(p) {
      const capL = 'M200,128 C170,96 120,70 64,84 C78,96 86,112 90,134 C120,124 160,122 200,128Z';
      const capR = 'M200,128 C230,96 280,70 336,84 C322,96 314,112 310,134 C280,124 240,122 200,128Z';
      const grapes = (x, y) => [[0, 0], [-8, 8], [8, 8], [0, 16]].map(([dx, dy]) => wc(circ(x + dx, y + dy, 7), C.grape, { w: 1.6 })).join('') + inkLine(`M${x},${y - 6} L${x},${y - 14}`, 2);
      return `
        ${shoulders('#5b4a8c', '#3a2e60')}
        ${wc('M126,314 C150,334 250,334 274,314 C282,332 276,350 262,356 C230,368 170,368 138,356 C124,350 118,332 126,314Z', C.leaf, { w: 2.6 })}
        ${[150, 200, 250].map(x => wc(`M${x},330 l10,14 l-10,14 l-10,-14z`, C.gold, { w: 1.4 })).join('')}
        ${ears(p, { l: [92, 150], r: [308, 150], rad: 60 })}
        ${face(p, { mood: 'grin', brow: 8 })}
        ${wc('M112,198 C126,172 160,170 200,186 C240,170 274,172 288,198 C280,226 248,232 230,224 C216,218 208,210 200,210 C192,210 184,218 170,224 C152,232 120,226 112,198Z', '#3f5a2e', { w: 3 })}
        ${wc(ell(162, 206, 15, 14), C.ink, { ink: false })}${wc(ell(238, 206, 15, 14), C.ink, { ink: false })}
        <path d="${circ(167, 200, 5)}" fill="#fff"/><path d="${circ(243, 200, 5)}" fill="#fff"/>
        ${inkLine('M150,180 L122,170 M250,180 L278,170', 2.4)}
        ${wc(capL, '#6a3e7a', { w: 3 })}${wc(capR, C.leaf, { w: 3 })}
        ${wc('M110,138 C140,118 260,118 290,138 C292,150 288,158 282,160 C250,148 150,148 118,160 C112,158 108,150 110,138Z', C.gold, { w: 2.6 })}
        ${grapes(64, 90)}${grapes(336, 90)}`;
    },
  },
};

export function portrait(key, seed = 30) {
  const p = cast[key];
  return svgDoc(S, S, `<g>${p.draw(p)}</g>`, { seed });
}

// round avatar badge: carved wood ring, gold inlay, the bust cropped inside, a sprig of vine
export function avatar(key, { size = 200, active = false, seed = 40, painted = null } = {}) {
  const p = cast[key];
  const bg = { scout: '#e6d6b8', seer: '#cfd6e4', guardian: '#d5dcc4', trickster: '#e2d2e6' }[key];
  const body = `
    <clipPath id="ac"><circle cx="100" cy="100" r="80"/></clipPath>
    ${active ? `<circle cx="100" cy="100" r="96" fill="${C.lanternGlow}" opacity=".6" filter="url(#glow)"/>` : ''}
    ${wc(circ(100, 100, 92), C.wood700, { w: 3 })}
    ${wc(circ(100, 100, 92), C.wood500, { ink: false, op: 0.6, transform: 'translate(-3,-3) scale(1.03)' })}
    <circle cx="100" cy="100" r="84" fill="none" stroke="${active ? C.lantern : C.gold}" stroke-width="3"/>
    <g clip-path="url(#ac)"><circle cx="100" cy="100" r="80" fill="${bg}"/>
      <circle cx="100" cy="100" r="80" fill="url(#avVig)"/>
      ${painted ? `<image href="${painted}" x="18" y="14" width="164" height="164" preserveAspectRatio="xMidYMin slice"/>` : `<g transform="translate(0,-2) scale(.5)">${p.draw(p)}</g>`}</g>
    <circle cx="100" cy="100" r="80" fill="none" stroke="${C.ink}" stroke-width="3" filter="url(#ink)"/>
    ${wc('M150,170 C162,160 176,160 184,168 C174,176 160,178 150,170Z', C.leaf, { w: 1.6 })}
    ${wc('M164,152 C176,138 190,140 194,150 C184,156 172,158 164,152Z', '#86a24a', { w: 1.6 })}
    ${inkLine('M140,182 C156,172 172,160 196,146', 1.8)}`;
  return svgDoc(size, size, `<g transform="scale(${size / 200})">${body}</g>`, {
    seed, extraDefs: `<radialGradient id="avVig" cx="50%" cy="40%" r="60%"><stop offset="60%" stop-color="#fff" stop-opacity="0"/><stop offset="100%" stop-color="#3a2a18" stop-opacity=".3"/></radialGradient>`,
  });
}
