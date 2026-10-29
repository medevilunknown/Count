// Rasterize SVG sources to PNG (and WebP) in headless Chromium so fonts + filters render exactly as browsers show them.
import { chromium } from 'playwright';
import sharp from 'sharp';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs/promises';

const FS = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../node_modules/@fontsource');
const face = (fam, dir, file, w = 400) =>
  `@font-face{font-family:'${fam}';font-weight:${w};src:url('${pathToFileURL(path.join(FS, dir, 'files', file)).href}') format('woff2');}`;
export const FONT_CSS = [
  face('Andika', 'andika', 'andika-latin-400-normal.woff2'),
  face('Andika', 'andika', 'andika-latin-700-normal.woff2', 700),
  face('Fondamento', 'fondamento', 'fondamento-latin-400-normal.woff2'),
  face('Patrick Hand', 'patrick-hand', 'patrick-hand-latin-400-normal.woff2'),
  face('IM Fell English SC', 'im-fell-english-sc', 'im-fell-english-sc-latin-400-normal.woff2'),
].join('\n');

export async function withRenderer(fn) {
  const browser = await chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: 2 });
  await page.setContent(`<html><head><style>${FONT_CSS} html,body{margin:0;background:transparent}</style></head><body><div id="s"></div>
    <span style="font-family:Andika;font-weight:700">a</span><span style="font-family:Andika">a</span><span style="font-family:Fondamento">a</span><span style="font-family:'Patrick Hand'">a</span><span style="font-family:'IM Fell English SC'">a</span></body></html>`);
  await page.evaluate(() => document.fonts.ready);
  const render = async (svg, outPng, { webp = true, webpWidths = [] } = {}) => {
    await page.evaluate(s => { document.getElementById('s').innerHTML = s; }, svg);
    await page.evaluate(() => document.fonts.ready);
    const el = await page.$('#s svg');
    await fs.mkdir(path.dirname(outPng), { recursive: true });
    await el.screenshot({ path: outPng, omitBackground: true });
    if (webp) await sharp(outPng).webp({ quality: 90, alphaQuality: 95 }).toFile(outPng.replace(/\.png$/, '.webp'));
    for (const w of webpWidths) await sharp(outPng).resize({ width: w }).webp({ quality: 88 }).toFile(outPng.replace(/\.png$/, `@${w}w.webp`));
  };
  try { return await fn(render); } finally { await browser.close(); }
}
