// Copies the web-sized art the client needs from packages/art/dist into public/art.
import fs from 'node:fs';
import path from 'node:path';
const src = path.resolve('../../packages/art/dist');
const out = path.resolve('public/art');
const pick = [
  ['raster/cards-phone', /@180w\.webp$/], ['raster/cards', /^back-.*@180w\.webp$|^slot@180w\.webp$/], ['raster/jokers', /-0@180w\.webp$/],
  ['raster/avatars', /@96w\.webp$/], ['raster/characters', /@240w\.webp$/], ['raster/icons', /\.webp$/],
  ['raster/ui', /^(btn-|panel-|logo|seat-plate|flower-sprig|lantern|vine-corner).*\.webp$/],
  ['raster/scenes', /^(table-mobile@780w|table-desktop@1600w|menu@780w|loading@768w)\.webp$/],
  ['mobile', /^(icon-192|icon-512|icon-180)\.png$/],
];
let n = 0;
for (const [dir, re] of pick) {
  const from = path.join(src, dir);
  if (!fs.existsSync(from)) { console.warn(`missing ${from}; run the art build first`); continue; }
  const to = path.join(out, path.basename(dir));
  fs.mkdirSync(to, { recursive: true });
  for (const f of fs.readdirSync(from)) if (re.test(f)) { fs.copyFileSync(path.join(from, f), path.join(to, f)); n++; }
}
fs.copyFileSync(path.join(src, 'tokens.css'), path.resolve('src/tokens.css'));
console.log(`copied ${n} art files`);
