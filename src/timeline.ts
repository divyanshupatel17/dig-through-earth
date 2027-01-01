// One clock for picture, sound and haptics. All times in seconds.
export type Beats = { land: number; open: [number, number]; drill: [number, number]; swing: [number, number]; exit: number; end: number };
export const FULL: Beats = { land: 1.3, open: [1.45, 2.35], drill: [1.35, 5.35], swing: [4.3, 5.4], exit: 5.35, end: 6.7 };
/** Reduced motion: no flight, no shake, no roll. Cuts hide behind a fade. */
export const CALM: Beats = { land: 0.1, open: [0, 0.01], drill: [0.3, 2.2], swing: [2.4, 2.41], exit: 2.4, end: 2.9 };
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const span = (t: number, [a, b]: [number, number]) => clamp((t - a) / (b - a));
export const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
/** Drill height along the axis: 1 is the start, -1 the exit. Slow bite, then faster. */
export const drillY = (t: number, b: Beats) => { const x = span(t, b.drill); return 1 - 2 * (x * 0.55 + 0.45 * x * x * (3 - 2 * x)); };
export const LAYERS = [
  { name: 'Crust', from: 0, to: 35, r: 0.986 },
  { name: 'Mantle', from: 35, to: 2890, r: 0.76 },
  { name: 'Outer core', from: 2890, to: 5150, r: 0.37 },
  { name: 'Inner core', from: 5150, to: 6371, r: 0.09 },
] as const;
export const layerAt = (y: number) => { const depth = (1 - Math.abs(y)) * 6371; return LAYERS.findIndex((l) => depth <= l.to + 1); };
