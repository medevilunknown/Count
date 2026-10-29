// COUNT design tokens — single source of truth for art generators and the web client.
export const color = {
  ink: '#2b2620',
  inkSoft: '#4a433a',
  inkFaint: '#7a7064',

  cream: '#f5eddf',
  parchment: '#f2e8d4',
  parchment2: '#e7d9bd',
  parchmentShade: '#c9b48e',

  sage100: '#d5dcc4',
  sage300: '#aab896',
  sage500: '#83936f',
  sage700: '#5a6a4d',
  sage900: '#323d2e',

  slate700: '#3b4036',
  slate800: '#2f332b',
  slate900: '#23271f',

  wood300: '#c39468',
  wood500: '#8f6240',
  wood700: '#5e3d26',
  wood900: '#3a2517',

  leaf: '#6f8a3e',
  leafLight: '#a3b85e',
  acorn: '#8a5a32',
  acornCap: '#5a3a22',
  grape: '#5b4a8c',
  grapeLight: '#8a7bc0',
  toadstool: '#b0443a',
  toadstoolLight: '#d9725e',
  gold: '#d3a24a',
  goldLight: '#f0cd7c',

  lantern: '#ffd98a',
  lanternGlow: '#ffb24a',

  danger: '#a8443a',
  success: '#6f8a3e',
  info: '#5b6f8c',
};

export const suits = {
  leaf:      { name: 'Leaf',      standard: 'clubs',    fill: color.leaf,      light: color.leafLight,      text: '#4e6a26' },
  acorn:     { name: 'Acorn',     standard: 'spades',   fill: color.acorn,     light: '#c08a56',            text: '#5a3a22' },
  berry:     { name: 'Berry',     standard: 'hearts',   fill: color.grape,     light: color.grapeLight,     text: '#4a3a7a' },
  toadstool: { name: 'Toadstool', standard: 'diamonds', fill: color.toadstool, light: color.toadstoolLight, text: '#9a3328' },
};

export const ranks = [
  { r: 'A', value: 1 }, { r: '2', value: 2 }, { r: '3', value: 3 }, { r: '4', value: 4 },
  { r: '5', value: 5 }, { r: '6', value: 6, power: 'peek' }, { r: '7', value: 7, power: 'peek' },
  { r: '8', value: 8, power: 'swap' }, { r: '9', value: 9, power: 'swap' }, { r: '10', value: 10 },
  { r: 'J', value: 10 }, { r: 'Q', value: 10 }, { r: 'K', value: 10 }, // CABO rules (2026-10-29): face cards 10, no power.
];
// Deck = 52 suited cards + 2 Jokers (Dusk, Grove). Joker: 0 points, NO power. (Decided 2026-10-28; replaces the original 'no jokers' rule.)
export const jokers = [{ id: 'JK-dusk', variant: 'dusk', value: 0 }, { id: 'JK-grove', variant: 'grove', value: 0 }];

export const font = {
  display: "'Fondamento', 'IM Fell English SC', Georgia, serif",
  ui: "'Andika', 'Patrick Hand', system-ui, sans-serif",
  hand: "'Patrick Hand', 'Andika', system-ui, sans-serif",
};

export const tokens = {
  color,
  font,
  radius: { xs: 4, sm: 8, md: 12, lg: 18, card: 14, pill: 999 },
  space: { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48 },
  size: { touch: 44, cardW: 250, cardH: 350, cardRatio: 1.4 },
  shadow: {
    card: '0 2px 0 rgba(43,38,32,.55), 0 6px 14px rgba(35,25,15,.28)',
    lift: '0 3px 0 rgba(43,38,32,.6), 0 14px 28px rgba(35,25,15,.35)',
    panel: '0 3px 0 rgba(20,16,12,.6), 0 10px 30px rgba(20,16,12,.35)',
    glowTurn: '0 0 0 3px #ffd98a, 0 0 22px 6px rgba(255,178,74,.55)',
    glowSelect: '0 0 0 3px #a3b85e, 0 0 18px 4px rgba(163,184,94,.6)',
  },
  motion: {
    fast: 140, base: 220, slow: 380, flip: 420, deal: 520,
    easeOut: 'cubic-bezier(.22,1,.36,1)', easeInOut: 'cubic-bezier(.65,0,.35,1)', spring: { stiffness: 420, damping: 32 },
  },
};
