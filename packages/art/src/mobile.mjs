import { color as C } from './tokens.mjs';
import { wc, inkLine, circ, ell, pip, svgDoc } from './lib.mjs';

// Icon backdrop: dark forest with a lantern glow; full-bleed so any OS mask works.
export function iconBackground(size = 1024) {
  const body = `
    <radialGradient id="ib" cx="50%" cy="42%" r="70%"><stop offset="0" stop-color="#4c6a3c"/><stop offset=".6" stop-color="#2c3d27"/><stop offset="1" stop-color="#18210f"/></radialGradient>
    <radialGradient id="lg" cx="50%" cy="38%" r="40%"><stop offset="0" stop-color="${C.lantern}" stop-opacity=".45"/><stop offset="1" stop-color="${C.lantern}" stop-opacity="0"/></radialGradient>
    <rect width="${size}" height="${size}" fill="url(#ib)"/>
    <rect width="${size}" height="${size}" fill="${C.sage900}" opacity=".25" filter="url(#paper)"/>
    <rect width="${size}" height="${size}" fill="url(#lg)"/>`;
  return svgDoc(size, size, body, { seed: 140 });
}
// Grapes + leaves sprig laid over the fanned cards.
export function iconSprig() {
  const body = `<g transform="translate(150,140)">
    <g transform="translate(-70,-40) rotate(-35) scale(1.1)">${pip.leaf(1)}</g>
    <g transform="translate(64,-52) rotate(30) scale(.9)">${pip.leaf(1, { fill: '#86a24a', light: C.leafLight })}</g>
    <g transform="translate(0,10) scale(1.5)">${pip.berry(1)}</g></g>`;
  return svgDoc(300, 300, body, { seed: 141 });
}
