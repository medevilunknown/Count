// Prepares generated paintings (painted/source) for the build: trims paper vignettes off busts, upscales scenes.
import sharp from 'sharp';
const S = 'painted/source/', O = 'painted/';
// busts: crop inside the painted vignette so circular avatars never show white paper
const bust = { scout: [110, 70, 820], seer: [100, 80, 820], guardian: [90, 70, 840], trickster: [100, 60, 840] };
for (const [k, [left, top, size]] of Object.entries(bust))
  await sharp(S + k + '.png').extract({ left, top, width: size, height: size }).resize(1024, 1024, { kernel: 'lanczos3' }).png().toFile(`${O}characters/${k}.png`);
await sharp(S + 'table-mobile.png').resize(1170, 2080, { kernel: 'lanczos3' }).png().toFile(O + 'scenes/table-mobile.png');
await sharp(S + 'table-landscape.png').resize(2048, 1152, { kernel: 'lanczos3' }).png().toFile(O + 'scenes/table-desktop.png');
await sharp(S + 'lobby.png').resize(1170, 2048, { kernel: 'lanczos3' }).png().toFile(O + 'scenes/menu.png');
await sharp(S + 'loading.png').resize(1536, 1536, { kernel: 'lanczos3' }).png().toFile(O + 'scenes/loading.png');
console.log('painted ready');
