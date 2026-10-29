# Painted art drop-in

Put final painted files here with these exact names, then run the build. Any file present replaces the code-drawn version; anything missing falls back to the code-drawn art, so you can deliver them one at a time.

| File | Size (min) | Notes |
|---|---|---|
| `characters/scout.png` | 1024×1024 | Square bust. Face in the upper-middle third, so the round avatar crop (top-anchored) keeps the eyes. Plain or softly painted background. |
| `characters/seer.png` | 1024×1024 | Same framing as Scout. |
| `characters/guardian.png` | 1024×1024 | Same framing. |
| `characters/trickster.png` | 1024×1024 | Same framing. |
| `scenes/table-desktop.png` | 3200×1800 (16:9) | Stump centred, top surface roughly 70% wide × 66% tall of the frame; keep the middle clear of busy detail, cards sit there. |
| `scenes/table-mobile.png` | 1560×3376 (portrait) | Stump centred around 47% height; bottom 25% darker and quiet, the player's hand and buttons sit there. |
| `scenes/menu.png` | 3200×1800 | Light, low-contrast backdrop for menus; text and parchment panels sit on top. |

`.jpg` and `.webp` also work. All art must be original or licensed for COUNT.

```
cd packages/art
PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers node build.mjs --only=chars,scene
```

## Floot studio sync

The Floot "COUNT Art Studio" page draws cards, frames and icons with the same generator. After changing `src/cards.mjs`, `src/ui.mjs` or `src/tokens.mjs`, rebuild its helper:

```
npx esbuild floot-entry.mjs --bundle --format=esm --minify --outfile=dist/floot-countArt.js
```

then paste the bundle into the Floot file `helpers/countArt.tsx`, keeping the `// @ts-nocheck` header and the `scopeSvg` / `svgUri` helpers at the bottom. Frames are 120×72 SVGs there, so use `border-image-slice: 22 fill`; the 2× WebP frames in the gallery use 44.
