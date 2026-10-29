import { color as C } from './tokens.mjs';

// ---------- shared SVG filter defs (watercolor + ink + paper) ----------
// seedOffset lets each asset get its own pigment pattern so 52 cards don't look stamped.
export function filters(seed = 1) {
  return `
  <filter id="wc" x="-15%" y="-15%" width="130%" height="130%" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="${seed}" result="warp"/>
    <feDisplacementMap in="SourceGraphic" in2="warp" scale="3" xChannelSelector="R" yChannelSelector="G" result="shape"/>
    <feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="4" seed="${seed + 11}" result="blot"/>
    <feColorMatrix in="blot" type="matrix" values="0.3 0 0 0 0.79  0.3 0 0 0 0.79  0.3 0 0 0 0.79  0 0 0 0 1" result="light"/>
    <feBlend in="shape" in2="light" mode="multiply" result="pig"/>
    <feGaussianBlur in="shape" stdDeviation="2.4" result="soft"/>
    <feComposite in="shape" in2="soft" operator="arithmetic" k2="1" k3="-1" result="edgeRaw"/>
    <feColorMatrix in="edgeRaw" type="matrix" values="0 0 0 0 0.17  0 0 0 0 0.13  0 0 0 0 0.09  0 0 0 2.2 0" result="edge"/>
    <feComposite in="edge" in2="pig" operator="over" result="pooled"/>
    <feComposite in="pooled" in2="shape" operator="in"/>
  </filter>
  <filter id="ink" x="-10%" y="-10%" width="120%" height="120%">
    <feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves="2" seed="${seed + 5}" result="w"/>
    <feDisplacementMap in="SourceGraphic" in2="w" scale="1.6" xChannelSelector="R" yChannelSelector="G"/>
  </filter>
  <filter id="paper" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="${seed + 3}" result="g"/>
    <feColorMatrix in="g" type="matrix" values="0 0 0 0 0.45  0 0 0 0 0.36  0 0 0 0 0.24  0 0 0 -0.9 0.48" result="grain"/>
    <feTurbulence type="fractalNoise" baseFrequency="0.012" numOctaves="3" seed="${seed + 8}" result="m"/>
    <feColorMatrix in="m" type="matrix" values="0 0 0 0 0.62  0 0 0 0 0.48  0 0 0 0 0.28  0 0 0 -0.7 0.3" result="mottle"/>
    <feComposite in="grain" in2="SourceGraphic" operator="in" result="g2"/>
    <feComposite in="mottle" in2="SourceGraphic" operator="in" result="m2"/>
    <feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="m2"/><feMergeNode in="g2"/></feMerge>
  </filter>
  <filter id="softShadow" x="-20%" y="-20%" width="140%" height="150%">
    <feGaussianBlur in="SourceAlpha" stdDeviation="4"/><feOffset dy="4"/>
    <feComponentTransfer><feFuncA type="linear" slope="0.35"/></feComponentTransfer>
    <feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge>
  </filter>
  <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
    <feGaussianBlur stdDeviation="8"/>
  </filter>`;
}

// watercolor-filled shape with wobbly ink outline
export function wc(d, fill, { w = 2.4, stroke = C.ink, op = 1, ink = true, transform = '' } = {}) {
  const t = transform ? ` transform="${transform}"` : '';
  return `<g${t}><path d="${d}" fill="${fill}" opacity="${op}" filter="url(#wc)"/>${
    ink ? `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round" filter="url(#ink)"/>` : ''
  }</g>`;
}
export const inkLine = (d, w = 2, stroke = C.ink, extra = '') =>
  `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" filter="url(#ink)" ${extra}/>`;
export const circ = (cx, cy, r) => `M${cx - r},${cy}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0z`;
export const ell = (cx, cy, rx, ry) => `M${cx - rx},${cy}a${rx},${ry} 0 1,0 ${2 * rx},0a${rx},${ry} 0 1,0 ${-2 * rx},0z`;
export const rrect = (x, y, w, h, r) =>
  `M${x + r},${y}h${w - 2 * r}a${r},${r} 0 0 1 ${r},${r}v${h - 2 * r}a${r},${r} 0 0 1 ${-r},${r}h${-(w - 2 * r)}a${r},${r} 0 0 1 ${-r},${-r}v${-(h - 2 * r)}a${r},${r} 0 0 1 ${r},${-r}z`;
// chamfered (clipped-corner) frame — the reference's signature panel/button silhouette
export const chamfer = (x, y, w, h, c) =>
  `M${x + c},${y}H${x + w - c}L${x + w},${y + c}V${y + h - c}L${x + w - c},${y + h}H${x + c}L${x},${y + h - c}V${y + c}Z`;

// ---------- suit pips, drawn in a 100x100 box centred on 0,0 ----------
export const pip = {
  leaf(s = 1, tone) {
    const f = tone?.fill ?? C.leaf, l = tone?.light ?? C.leafLight;
    const body = 'M0,-44 C10,-30 18,-34 22,-24 C34,-26 40,-14 32,-4 C42,2 38,16 26,16 C24,26 14,30 4,22 L2,36 L-2,36 L-4,22 C-14,30 -24,26 -26,16 C-38,16 -42,2 -32,-4 C-40,-14 -34,-26 -22,-24 C-18,-34 -10,-30 0,-44 Z';
    const hi = 'M-2,-34 C-8,-24 -18,-20 -26,-14 C-18,-6 -12,4 -4,12 Z';
    return `<g transform="scale(${s})">${wc(body, f)}${wc(hi, l, { ink: false, op: 0.55 })}
      ${inkLine('M0,34 L0,-34 M0,-6 L-18,-18 M0,-6 L18,-18 M0,8 L-16,4 M0,8 L16,4', 1.8)}</g>`;
  },
  acorn(s = 1) {
    const nut = 'M-22,-4 C-24,18 -10,36 0,42 C10,36 24,18 22,-4 Z';
    const cap = 'M-30,-4 C-30,-22 -16,-32 0,-32 C16,-32 30,-22 30,-4 C20,2 -20,2 -30,-4 Z';
    const stem = 'M-3,-31 C-4,-40 0,-46 6,-48 L8,-44 C4,-42 2,-38 3,-31 Z';
    const hatch = [];
    for (let i = -24; i <= 24; i += 8) hatch.push(`M${i - 6},-6 L${i + 6},-24`);
    for (let i = -24; i <= 24; i += 8) hatch.push(`M${i + 6},-6 L${i - 6},-24`);
    return `<g transform="scale(${s})">${wc(nut, '#b98450')}${wc('M-14,4 C-14,18 -6,30 -2,34 C-10,22 -10,10 -8,2Z', '#e2b880', { ink: false, op: 0.8 })}
      ${wc(cap, C.acornCap)}<g opacity=".55">${inkLine(hatch.join(' '), 1.1, '#2a1a0f', 'clip-path="url(#capClip)"')}</g>
      ${wc(stem, C.acornCap, { w: 1.8 })}</g>`;
  },
  berry(s = 1) {
    const g = [[-15, -12], [0, -14], [15, -12], [-8, 2], [8, 2], [-20, 4], [20, 4], [0, 16], [-11, 17], [11, 17], [0, 30]];
    const grapes = g.map(([x, y]) => wc(circ(x, y, 9.5), C.grape, { w: 2 }) +
      `<path d="${circ(x - 3, y - 3.5, 2.6)}" fill="#cfc4f0" opacity=".85"/>`).join('');
    return `<g transform="scale(${s})">
      ${wc('M-2,-24 C-14,-40 -32,-36 -34,-28 C-26,-30 -18,-26 -12,-20 Z', C.leaf, { w: 1.8 })}
      ${wc('M2,-24 C14,-42 34,-38 36,-28 C26,-30 16,-26 10,-20 Z', '#86a24a', { w: 1.8 })}
      ${inkLine('M0,-22 C0,-32 2,-40 6,-46', 2.4)}${grapes}</g>`;
  },
  toadstool(s = 1) {
    const cap = 'M-36,0 C-36,-28 -18,-40 0,-40 C18,-40 36,-28 36,0 C24,6 -24,6 -36,0 Z';
    const stem = 'M-11,2 C-13,18 -15,30 -18,38 C-6,42 6,42 18,38 C15,30 13,18 11,2 Z';
    const spots = [[-18, -18, 6], [4, -28, 5], [20, -12, 6.5], [-4, -10, 4], [-28, -4, 3.5]]
      .map(([x, y, r]) => wc(circ(x, y, r), '#f7eedc', { w: 1.4 })).join('');
    return `<g transform="scale(${s})">${wc(stem, '#efe1c2')}${inkLine('M-6,10 C-7,20 -8,28 -10,34', 1.2, C.inkSoft)}
      ${wc(cap, C.toadstool)}${wc('M-28,-6 C-26,-24 -14,-32 -2,-34 C-14,-26 -20,-16 -22,-4Z', C.toadstoolLight, { ink: false, op: 0.7 })}${spots}
      ${inkLine('M-22,2 C-10,5 10,5 22,2', 1.2, C.inkSoft)}</g>`;
  },
};
export const capClipDef = `<clipPath id="capClip"><path d="M-30,-4 C-30,-22 -16,-32 0,-32 C16,-32 30,-22 30,-4 C20,2 -20,2 -30,-4 Z"/></clipPath>`;

// ---------- power icons, 100x100 centred ----------
export const powerIcon = {
  peek(s = 1) { // a card with a lifted corner and a small eye — "look at your own card"
    return `<g transform="scale(${s})">
      ${wc('M-26,-36 L18,-36 L26,-28 L26,36 L-26,36 Z', C.sage300)}
      ${wc('M2,36 L26,12 L26,36 Z', C.parchment, { w: 2 })}
      ${wc(ell(-2, -6, 16, 10), C.parchment, { w: 2.2 })}${wc(circ(-2, -6, 6), C.ink, { ink: false })}
      <path d="${circ(0, -8, 2)}" fill="#fff"/></g>`;
  },
  spy(s = 1) { // a watchful eye — "look at an opponent's card"
    return `<g transform="scale(${s})">
      ${wc('M-40,0 C-24,-26 24,-26 40,0 C24,26 -24,26 -40,0 Z', C.parchment, { w: 2.6 })}
      ${wc(circ(0, 0, 15), C.sage500, { w: 2.2 })}${wc(circ(0, 0, 7), C.ink, { ink: false })}
      <path d="${circ(4, -5, 3.2)}" fill="#fff"/>
      ${inkLine('M-30,-14 L-36,-22 M-14,-22 L-16,-31 M0,-24 L0,-33 M14,-22 L16,-31 M30,-14 L36,-22', 2.2)}</g>`;
  },
  swap(s = 1) { // two curved arrows — "blindly swap"
    const a1 = 'M-34,-6 C-34,-24 -18,-30 6,-28 L6,-38 L30,-20 L6,-4 L6,-14 C-12,-16 -22,-14 -24,-4 Z';
    const a2 = 'M34,6 C34,24 18,30 -6,28 L-6,38 L-30,20 L-6,4 L-6,14 C12,16 22,14 24,4 Z';
    return `<g transform="scale(${s})">${wc(a1, C.sage500)}${wc(a2, C.wood300)}</g>`;
  },
  none() { return ''; },
};

export const svgDoc = (w, h, body, { seed = 1, extraDefs = '' } = {}) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><defs>${filters(seed)}${capClipDef}${extraDefs}</defs>${body}</svg>`;
