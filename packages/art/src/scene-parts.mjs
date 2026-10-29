import { color as C } from './tokens.mjs';
import { wc, inkLine, circ, ell } from './lib.mjs';

export function lanternGroup(x, y, s = 1) {
  return `<g transform="translate(${x},${y}) scale(${s})">
    <circle cx="0" cy="${y > 0 ? 70 : 70}" r="90" fill="${C.lanternGlow}" opacity=".35" filter="url(#glow)"/>
    ${inkLine(`M0,${-y / s - 10} L0,-4`, 3, '#8f6240')}
    ${wc('M-24,8 H24 L16,-4 H-16 Z', C.wood700, { w: 2.4 })}
    ${wc('M-20,10 C-26,40 -26,86 -16,112 H16 C26,86 26,40 20,10 Z', C.lantern, { w: 2.4 })}
    ${wc(ell(0, 62, 11, 22), '#fff3c8', { ink: false, op: 0.9 })}
    ${wc('M0,46 C6,56 6,70 0,78 C-6,70 -6,56 0,46Z', '#ffa630', { w: 1.2 })}
    ${inkLine('M-10,12 C-14,44 -14,84 -8,110 M10,12 C14,44 14,84 8,110 M-22,60 H22', 1.8, C.wood900)}
    ${wc('M-26,110 H26 L20,126 H-20 Z', C.wood700, { w: 2.4 })}</g>`;
}
