// App icon (iOS/Android/PWA), adaptive-icon layers and splash screens, composited from the kit.
// Run after build.mjs. Usage: PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers node build-mobile.mjs
import sharp from 'sharp';
import fs from 'node:fs/promises';
import path from 'node:path';
import { withRenderer } from './src/render.mjs';
import { iconBackground, iconSprig } from './src/mobile.mjs';

const R = path.resolve('dist/raster'), O = path.resolve('dist/mobile');
await fs.mkdir(O, { recursive: true });
await withRenderer(async render => {
  await render(iconBackground(512), path.join(O, '_bg.png'), { webp: false });   // @2x -> 1024
  await render(iconSprig(), path.join(O, '_sprig.png'), { webp: false });        // @2x -> 600
});

const card = async (file, h, deg) => sharp(await sharp(path.join(R, file)).resize({ height: h }).png().toBuffer())
  .rotate(deg, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
const shadow = async (buf, blur = 14, op = 0.45) =>
  sharp(buf).ensureAlpha().linear([0, 0, 0, op], [10, 12, 6, 0]).blur(blur).png().toBuffer();

// Foreground: two fanned cards + grape sprig, kept inside the central 66% (adaptive-icon safe zone).
async function foreground(size = 1024) {
  const h = Math.round(size * 0.5);
  const back = await card('cards/back-sage.png', h, -14);
  const face = await card('cards-phone/7-berry.png', h, 11);
  const sprig = await sharp(path.join(O, '_sprig.png')).resize({ width: Math.round(size * 0.34) }).png().toBuffer();
  const meta = async b => sharp(b).metadata();
  const [mb, mf] = [await meta(back), await meta(face)];
  const cx = size / 2, cy = size / 2;
  const at = (m, dx, dy) => ({ left: Math.round(cx - m.width / 2 + dx * size), top: Math.round(cy - m.height / 2 + dy * size) });
  const layers = [
    { input: await shadow(back), ...at(mb, -0.1, 0.0) }, { input: back, ...at(mb, -0.11, -0.02) },
    { input: await shadow(face), ...at(mf, 0.1, 0.03) }, { input: face, ...at(mf, 0.09, 0.01) },
    { input: sprig, left: Math.round(size * 0.14), top: Math.round(size * 0.55) },
  ];
  return sharp({ create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(layers).png().toBuffer();
}

const fg = await foreground(1024);
const bg = await sharp(path.join(O, '_bg.png')).resize(1024, 1024).png().toBuffer();
await sharp(fg).toFile(path.join(O, 'icon-foreground.png'));
await sharp(bg).toFile(path.join(O, 'icon-background.png'));
// full icon: foreground scaled up a touch (no adaptive inset needed) over background
const fgBig = await sharp(fg).resize(1180, 1180).extract({ left: 78, top: 70, width: 1024, height: 1024 }).png().toBuffer();
const icon = await sharp(bg).composite([{ input: fgBig }]).png().toBuffer();
await sharp(icon).toFile(path.join(O, 'icon-1024.png'));
for (const s of [512, 192, 180, 167, 152, 120, 96, 48]) await sharp(icon).resize(s, s).png().toFile(path.join(O, `icon-${s}.png`));
// Play Store feature graphic 1024x500
const desk = path.join(R, 'scenes/table-desktop.png');
const logoBuf = await sharp(path.join(R, 'ui/logo.png')).resize({ width: 560 }).png().toBuffer();
await sharp(desk).resize(1024, 500, { fit: 'cover' }).composite([
  { input: Buffer.from(`<svg width="1024" height="500"><rect width="1024" height="500" fill="#10160c" opacity=".35"/></svg>`) },
  { input: logoBuf, left: 232, top: 110 }]).png().toFile(path.join(O, 'feature-graphic-1024x500.png'));

// Splash screens (portrait): mobile table, darkened, logo + lantern
async function splash(w, h, name) {
  const logo = await sharp(path.join(R, 'ui/logo.png')).resize({ width: Math.round(w * 0.78) }).png().toBuffer();
  const lm = await sharp(logo).metadata();
  const lantern = await sharp(path.join(R, 'ui/lantern.png')).resize({ height: Math.round(h * 0.09) }).png().toBuffer();
  const ln = await sharp(lantern).metadata();
  await sharp(path.join(R, 'scenes/table-mobile.png')).resize(w, h, { fit: 'cover' }).composite([
    { input: Buffer.from(`<svg width="${w}" height="${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#10160c" stop-opacity=".55"/><stop offset=".5" stop-color="#10160c" stop-opacity=".35"/><stop offset="1" stop-color="#10160c" stop-opacity=".8"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/></svg>`) },
    { input: logo, left: Math.round((w - lm.width) / 2), top: Math.round(h * 0.2 - lm.height / 2) },
  ]).png().toFile(path.join(O, name));
}
await splash(1290, 2796, 'splash-1290x2796.png'); // iPhone Pro Max
await splash(1080, 2400, 'splash-1080x2400.png'); // common Android
await sharp(path.join(O, 'splash-1290x2796.png')).resize({ width: 430 }).webp({ quality: 85 }).toFile(path.join(O, 'splash@430w.webp'));
await sharp(icon).resize(256, 256).webp({ quality: 90 }).toFile(path.join(O, 'icon@256w.webp'));
await sharp(path.join(O, 'feature-graphic-1024x500.png')).webp({ quality: 85 }).toFile(path.join(O, 'feature-graphic.webp'));
for (const f of ['_bg.png', '_sprig.png']) await fs.rm(path.join(O, f));
console.log('mobile assets done');
