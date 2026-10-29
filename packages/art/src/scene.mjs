import { color as C } from './tokens.mjs';
import { wc, inkLine, circ, ell, pip, svgDoc } from './lib.mjs';
import { lanternGroup } from './scene-parts.mjs';

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// Forest-stump table scene. Layout box is width x height; the stump is centred at (cx, cy).
export function table({ w = 1600, h = 900, cx = 800, cy = 500, rx = 560, ry = 300, seed = 7, mobile = false } = {}) {
  const r = rng(seed);
  const trees = Array.from({ length: mobile ? 7 : 14 }, (_, i) => {
    const x = (i + r() * 0.6) * (w / (mobile ? 7 : 14)); const tw = 28 + r() * 46;
    return `<path d="M${x},0 C${x - 4},${h * 0.3} ${x + 6},${h * 0.5} ${x - tw / 2},${h * 0.62} H${x + tw * 1.4} C${x + tw},${h * 0.5} ${x + tw + 4},${h * 0.3} ${x + tw},0Z" fill="${i % 2 ? '#1f2b20' : '#26352a'}" opacity="${0.75 + r() * 0.25}"/>`;
  }).join('');
  const bigTree = (x, flip) => `<g transform="translate(${x},0) scale(${flip},1)">
    ${wc(`M-40,-10 C-20,${h * 0.25} -50,${h * 0.45} -120,${h * 0.7} C-60,${h * 0.66} 40,${h * 0.66} 140,${h * 0.74} C90,${h * 0.5} 110,${h * 0.25} 120,-10Z`, C.wood700, { w: 4 })}
    ${inkLine(`M0,0 C10,${h * 0.2} -10,${h * 0.4} -30,${h * 0.6} M50,0 C60,${h * 0.25} 40,${h * 0.45} 60,${h * 0.66} M90,0 C96,${h * 0.2} 84,${h * 0.4} 100,${h * 0.6}`, 2.4, C.wood900, 'opacity=".7"')}
    ${wc(`M60,${h * 0.1} C80,${h * 0.25} 70,${h * 0.4} 86,${h * 0.55} C70,${h * 0.4} 66,${h * 0.25} 50,${h * 0.12}Z`, C.wood500, { ink: false, op: 0.5 })}</g>`;
  const rings = Array.from({ length: 9 }, (_, i) => {
    const k = 0.18 + i * 0.09;
    return `<path d="${ell(cx + (r() - 0.5) * 8, cy + (r() - 0.5) * 6, rx * k * (0.98 + r() * 0.04), ry * k)}" fill="none" stroke="${C.wood700}" stroke-width="${1.2 + r() * 1.4}" opacity="${0.35 + r() * 0.25}" filter="url(#ink)"/>`;
  }).join('');
  const cracks = Array.from({ length: 6 }, () => {
    const a = r() * Math.PI * 2; const l1 = 0.5 + r() * 0.35;
    return inkLine(`M${cx + Math.cos(a) * rx * 0.25},${cy + Math.sin(a) * ry * 0.25} L${cx + Math.cos(a + 0.05) * rx * l1},${cy + Math.sin(a + 0.05) * ry * l1}`, 1.6, C.wood900, 'opacity=".45"');
  }).join('');
  const roots = Array.from({ length: 7 }, (_, i) => {
    const a = Math.PI * (0.1 + (i / 6) * 0.8); const sx = cx + Math.cos(a) * rx * 0.9, sy = cy + Math.sin(a) * ry * 0.9 + 30;
    const ex = cx + Math.cos(a) * rx * 1.35, ey = cy + Math.sin(a) * ry * 1.5 + 60;
    return wc(`M${sx - 40},${sy} C${sx - 30},${sy + 40} ${ex - 30},${ey - 10} ${ex},${ey + 20} C${ex + 20},${ey} ${sx + 40},${sy + 30} ${sx + 40},${sy}Z`, i % 2 ? C.wood700 : '#6a4630', { w: 3 });
  }).join('');
  const shrooms = Array.from({ length: mobile ? 4 : 7 }, () => {
    const a = Math.PI * (0.15 + r() * 0.7); const x = cx + Math.cos(a) * rx * 1.05, y = cy + Math.sin(a) * ry * 1.05 + 44;
    return `<g transform="translate(${x},${y}) scale(${0.26 + r() * 0.2})">${pip.toadstool(1)}</g>`;
  }).join('');
  const leafCluster = (x, y, n, s) => Array.from({ length: n }, (_, i) =>
    `<g transform="translate(${x + (r() - 0.5) * 140 * s},${y + (r() - 0.5) * 100 * s}) rotate(${r() * 360}) scale(${(0.5 + r() * 0.6) * s})">${pip.leaf(1, i % 3 ? { fill: '#5d7a35', light: C.leafLight } : { fill: '#7f9a46', light: '#c2d27a' })}</g>`).join('');
  const canopy = Array.from({ length: mobile ? 26 : 46 }, () => {
    const x = r() * w, y = r() * h * 0.22 - 20, rr = (mobile ? 50 : 60) + r() * 70;
    const g = ['#1d2a1a', '#24331f', '#2d3f26', '#3a5130'][Math.floor(r() * 4)];
    return wc(ell(x, y, rr, rr * 0.7), g, { ink: r() > 0.5, w: 2, stroke: '#141c10' });
  }).join('') + Array.from({ length: mobile ? 14 : 26 }, () =>
    `<g transform="translate(${r() * w},${r() * h * 0.26}) rotate(${r() * 360}) scale(${0.4 + r() * 0.4})">${pip.leaf(1, { fill: r() > 0.5 ? '#4f6a30' : '#5d7a35', light: '#8fa858' })}</g>`).join('');
  const barkTicks = inkLine(Array.from({ length: 90 }, (_, i) => {
    const a = (i / 90) * Math.PI * 2 + r() * 0.03; const c = Math.cos(a), sn = Math.sin(a);
    return `M${cx + c * rx * 0.955},${cy + sn * ry * 0.94} L${cx + c * rx * 0.995},${cy + sn * ry * 0.995}`;
  }).join(' '), 1.4, C.wood900, 'opacity=".6"');
  const rimMoss = [0.08, 0.42, 0.58, 0.92, 1.25, 1.75].map(t => {
    const a = Math.PI * t; const x = cx + Math.cos(a) * rx * 0.97, y = cy + Math.sin(a) * ry * 0.97;
    return wc(ell(x, y, 34, 11), '#3f5a2a', { w: 1.8, transform: `rotate(${(Math.atan2(Math.sin(a) * ry, Math.cos(a) * rx) * 180) / Math.PI + 90} ${x} ${y})` }) +
      `<g transform="translate(${x},${y - 6}) rotate(${r() * 360}) scale(.32)">${pip.leaf(1)}</g><g transform="translate(${x + 18},${y + 2}) rotate(${r() * 360}) scale(.26)">${pip.leaf(1, { fill: '#86a24a', light: C.leafLight })}</g>`;
  }).join('');
  const lanterns = (mobile ? [[w * 0.18, 70], [w * 0.82, 110]] : [[w * 0.22, 60], [w * 0.36, 30], [w * 0.64, 40], [w * 0.78, 80], [w * 0.88, 170]])
    .map(([x, y]) => lanternGroup(x, y, mobile ? 0.5 : 0.62)).join('');
  const body = `
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1c271d"/><stop offset=".55" stop-color="#2b3a27"/><stop offset="1" stop-color="#1e261a"/></linearGradient>
    <radialGradient id="haze" cx="50%" cy="38%" r="55%"><stop offset="0" stop-color="#d9c78a" stop-opacity=".35"/><stop offset="1" stop-color="#d9c78a" stop-opacity="0"/></radialGradient>
    <radialGradient id="top" cx="50%" cy="45%" r="55%"><stop offset="0" stop-color="#b98a5c"/><stop offset=".7" stop-color="#9b6d47"/><stop offset="1" stop-color="#7a5234"/></radialGradient>
    <radialGradient id="vigS" cx="50%" cy="50%" r="72%"><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#0b0f08" stop-opacity=".7"/></radialGradient>
    <rect width="${w}" height="${h}" fill="url(#sky)"/>
    <rect width="${w}" height="${h}" fill="url(#haze)"/>
    <g filter="url(#wc)">${trees}</g>
    ${bigTree(mobile ? -30 : 70, 1)}${bigTree(mobile ? w + 30 : w - 70, -1)}
    <path d="M0,${h * 0.62} C${w * 0.3},${h * 0.56} ${w * 0.7},${h * 0.56} ${w},${h * 0.62} V${h} H0Z" fill="#2c3a24" filter="url(#wc)"/>
    ${canopy}
    ${lanterns}
    ${roots}
    <path d="${ell(cx, cy + 34, rx * 1.02, ry * 1.02)}" fill="#1a120b" opacity=".55" filter="url(#glow)"/>
    ${wc(`M${cx - rx},${cy} C${cx - rx},${cy + ry * 0.4} ${cx - rx * 0.7},${cy + ry + 40} ${cx},${cy + ry + 44} C${cx + rx * 0.7},${cy + ry + 40} ${cx + rx},${cy + ry * 0.4} ${cx + rx},${cy}Z`, '#5a3a24', { w: 4 })}
    ${inkLine(Array.from({ length: 16 }, (_, i) => { const x = cx - rx + (i + 0.5) * (2 * rx / 16); return `M${x},${cy + ry * 0.5} C${x + 4},${cy + ry * 0.7} ${x - 4},${cy + ry * 0.85} ${x},${cy + ry + 20}`; }).join(' '), 2, C.wood900, 'opacity=".55"')}
    ${wc(ell(cx, cy, rx, ry), C.wood700, { w: 4 })}
    <path d="${ell(cx, cy, rx * 0.95, ry * 0.93)}" fill="url(#top)" filter="url(#paper)"/>
    ${barkTicks}${rings}${cracks}${rimMoss}
    <path d="${ell(cx, cy, rx * 0.95, ry * 0.93)}" fill="none" stroke="${C.ink}" stroke-width="2.6" filter="url(#ink)"/>
    ${shrooms}
    ${leafCluster(40, h - 40, 9, 1.1)}${leafCluster(w - 40, h - 40, 9, 1.1)}${leafCluster(w * 0.5 - rx * 0.9, cy - ry * 0.7, 4, 0.6)}${leafCluster(w * 0.5 + rx * 0.9, cy - ry * 0.7, 4, 0.6)}
    <rect width="${w}" height="${h}" fill="url(#vigS)"/>`;
  return svgDoc(w, h, body, { seed });
}

// Lighter parchment backdrop for menus (home, lobby, profile)
export function menuBackdrop({ w = 1600, h = 900, seed = 12 } = {}) {
  const r = rng(seed);
  const hills = `<path d="M0,${h * 0.7} C${w * 0.2},${h * 0.6} ${w * 0.4},${h * 0.72} ${w * 0.6},${h * 0.64} C${w * 0.8},${h * 0.56} ${w * 0.9},${h * 0.66} ${w},${h * 0.62} V${h} H0Z" fill="${C.sage300}" opacity=".45" filter="url(#wc)"/>`;
  const trees = Array.from({ length: 12 }, (_, i) => {
    const x = (i + r()) * w / 12, y = h * (0.64 + r() * 0.04), th = h * (0.22 + r() * 0.16), cr = 50 + r() * 40, op = 0.22 + r() * 0.18;
    const blobs = [[0, -th, cr], [-cr * 0.7, -th + cr * 0.5, cr * 0.75], [cr * 0.7, -th + cr * 0.45, cr * 0.8], [0, -th - cr * 0.6, cr * 0.7]]
      .map(([dx, dy, rr]) => `<path d="${circ(x + dx, y + dy, rr)}" fill="${C.sage500}"/>`).join('');
    return `<g opacity="${op}" filter="url(#wc)"><path d="M${x - 8},${y} L${x - 5},${y - th} H${x + 5} L${x + 8},${y}Z" fill="${C.wood500}"/>${blobs}</g>`;
  }).join('');
  const body = `<rect width="${w}" height="${h}" fill="${C.cream}" filter="url(#paper)"/>${trees}${hills}
    <radialGradient id="mv" cx="50%" cy="45%" r="70%"><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#8a6a3c" stop-opacity=".3"/></radialGradient>
    <rect width="${w}" height="${h}" fill="url(#mv)"/>`;
  return svgDoc(w, h, body, { seed });
}
