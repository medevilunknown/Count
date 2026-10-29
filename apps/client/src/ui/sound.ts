// Tiny synthesized sound set (no audio files). Starts only after a user gesture, as browsers require.
let ctx: AudioContext | null = null;
let enabled = true;
let haptics = true;
export const setSound = (on: boolean) => { enabled = on; };
export const setHaptics = (on: boolean) => { haptics = on; };

function tone(freq: number, dur: number, type: OscillatorType = 'triangle', gain = 0.06, slide = 0) {
  if (!enabled) return;
  try {
    ctx ??= new AudioContext();
    const t = ctx.currentTime;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + dur);
  } catch { /* audio unavailable */ }
}
function buzz(ms: number | number[]) { if (haptics && 'vibrate' in navigator) try { navigator.vibrate(ms); } catch { /* ignore */ } }

export const sfx = {
  tap: () => tone(520, 0.05, 'sine', 0.03),
  draw: () => { tone(300, 0.09, 'triangle', 0.05, 1.6); buzz(8); },
  place: () => { tone(220, 0.08, 'square', 0.025, 0.7); buzz(10); },
  flip: () => tone(660, 0.07, 'triangle', 0.04, 1.3),
  power: () => { tone(440, 0.12, 'sine', 0.05, 1.5); setTimeout(() => tone(660, 0.14, 'sine', 0.04, 1.4), 90); },
  fail: () => { tone(200, 0.18, 'sawtooth', 0.04, 0.6); buzz([30, 40, 30]); },
  count: () => { [523, 659, 784].forEach((f, i) => setTimeout(() => tone(f, 0.18, 'triangle', 0.05), i * 110)); buzz([20, 30, 20]); },
  turn: () => { tone(784, 0.12, 'sine', 0.04); buzz(15); },
  win: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.24, 'triangle', 0.05), i * 140)),
};
