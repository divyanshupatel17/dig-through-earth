// Every sound is synthesised. The whole dig is scheduled up front, so it also renders offline for the demo video.
import { clamp, drillY, type Beats } from './timeline';
type Ctx = BaseAudioContext;

function noise(ctx: Ctx, seconds = 2, brown = false) {
  const b = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate), d = b.getChannelData(0);
  let last = 0;
  for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; }
  return b;
}

export function scheduleDig(ctx: Ctx, out: AudioNode, t0: number, b: Beats, water: boolean, from = 0) {
  const bus = ctx.createGain(); bus.connect(out);
  const white = noise(ctx), brown = noise(ctx, 3, true), sources: AudioScheduledSourceNode[] = [];
  const at = (t: number) => Math.max(ctx.currentTime, t0 + t - from);
  const env = (pts: [number, number][]) => { const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, ctx.currentTime); for (const [t, v] of pts) if (t >= from) g.gain.linearRampToValueAtTime(Math.max(v, 0.0001), at(t)); return g; };
  const play = (s: AudioScheduledSourceNode, a: number, z: number) => { if (z <= from) return; s.start(at(a)); s.stop(at(z)); sources.push(s); };
  const loop = (buf: AudioBuffer) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; return s; };
  const filter = (type: BiquadFilterType, f: number, q = 0.7) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
  const chain = (...n: AudioNode[]) => { n.reduce((a, c) => (a.connect(c), c)); n[n.length - 1].connect(bus); };
  const hit = (t: number, size: number) => {
    const o = ctx.createOscillator(); o.frequency.setValueAtTime(150 * size + 30, at(t)); o.frequency.exponentialRampToValueAtTime(30, at(t + 0.55 * size)); chain(o, env([[t, 0], [t + 0.008, 0.95 * size], [t + 0.9 * size, 0]])); play(o, t, t + size);
    const n = loop(white), f = filter('lowpass', 2600); f.frequency.setValueAtTime(2600, at(t)); f.frequency.exponentialRampToValueAtTime(130, at(t + 0.6 * size)); chain(n, f, env([[t, 0], [t + 0.006, 0.55 * size], [t + 0.7 * size, 0]])); play(n, t, t + size);
  };
  const [s, e] = [b.land, b.exit], steps = Array.from({ length: 13 }, (_, i) => s + ((e - s) * i) / 12), deep = (t: number) => clamp(1 - Math.abs(drillY(t, b)));

  // whoosh on the way in
  if (b.land > 0.5) { const n = loop(white), f = filter('bandpass', 300, 1.2); f.frequency.setValueAtTime(240, at(0)); f.frequency.linearRampToValueAtTime(1500, at(s - 0.1)); chain(n, f, env([[0, 0], [s * 0.7, 0.13], [s, 0]])); play(n, 0, s); }
  hit(s, 0.55);
  // rumble: louder and wider with depth
  const r = loop(brown), rf = filter('lowpass', 120); for (const t of steps) if (t >= from) rf.frequency.linearRampToValueAtTime(130 + deep(t) * 330, at(t));
  chain(r, rf, env([[s, 0], ...steps.slice(1, -1).map((t): [number, number] => [t, 0.42 + deep(t) * 0.5]), [e, 0.55], [e + 0.12, 0]])); play(r, s, e + 0.15);
  // drill whine with a chatter
  for (const [det, vol] of [[1, 0.05], [1.503, 0.028]]) {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(95 * det, at(s)); for (const t of steps) if (t >= from) o.frequency.linearRampToValueAtTime((120 + deep(t) * 250 + ((t - s) / (e - s)) * 110) * det, at(t));
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 27; lg.gain.value = 9; lfo.connect(lg).connect(o.frequency); play(lfo, s, e);
    chain(o, filter('bandpass', 900, 0.9), filter('lowpass', 2600), env([[s, 0], [s + 0.15, vol], [e - 0.1, vol * 1.5], [e + 0.05, 0]])); play(o, s, e + 0.1);
  }
  // grit
  const g = loop(white); chain(g, filter('bandpass', 3200, 1.4), env([[s, 0], [s + 0.1, 0.05], [(s + e) / 2, 0.02], [e, 0.06], [e + 0.05, 0]])); play(g, s, e + 0.1);
  // core hum
  for (const f of [46, 69.3, 92.4]) { const o = ctx.createOscillator(); o.frequency.value = f; chain(o, env([[s, 0], ...steps.map((t): [number, number] => [t, deep(t) ** 1.6 * 0.24]), [e, 0]])); play(o, s, e); }
  // breakthrough
  hit(e, 1.15);
  if (water) {
    const n = loop(white), f = filter('bandpass', 900, 0.5); f.frequency.setValueAtTime(500, at(e)); f.frequency.linearRampToValueAtTime(2600, at(e + 0.22)); f.frequency.exponentialRampToValueAtTime(600, at(e + 1.9)); chain(n, f, env([[e, 0], [e + 0.07, 0.5], [e + 0.5, 0.2], [e + 2, 0]])); play(n, e, e + 2.05);
    for (let i = 0; i < 16; i++) { const t = e + 0.4 + Math.random() * 1.2, o = ctx.createOscillator(), p = 500 + Math.random() * 900; o.frequency.setValueAtTime(p, at(t)); o.frequency.exponentialRampToValueAtTime(p * 1.9, at(t + 0.07)); chain(o, env([[t, 0], [t + 0.01, 0.035], [t + 0.09, 0]])); play(o, t, t + 0.1); }
  } else {
    const n = loop(brown); chain(n, filter('highpass', 180), filter('lowpass', 2200), env([[e, 0], [e + 0.05, 0.75], [e + 0.4, 0.32], [e + 1.5, 0]])); play(n, e, e + 1.55);
    for (let i = 0; i < 22; i++) { const t = e + 0.15 + Math.random() ** 1.5 * 1.3, k = loop(white), v = 0.03 + Math.random() * 0.06; chain(k, filter('bandpass', 700 + Math.random() * 2600, 5), env([[t, 0], [t + 0.003, v * 2.5], [t + 0.035, 0]])); play(k, t, t + 0.05); }
  }
  return { stop: () => { bus.gain.setTargetAtTime(0, ctx.currentTime, 0.03); sources.forEach((x) => { try { x.stop(ctx.currentTime + 0.2); } catch { /* ended */ } }); } };
}

const limiter = (ctx: Ctx) => { const c = ctx.createDynamicsCompressor(); c.threshold.value = -12; c.ratio.value = 8; c.attack.value = 0.003; c.release.value = 0.2; c.connect(ctx.destination); return c; };

export class Sound {
  private ctx?: AudioContext; private master?: GainNode; private dig?: { stop(): void }; muted: boolean;
  constructor() { let m = false; try { m = localStorage.getItem('dig.muted') === '1'; } catch { /* private mode */ } this.muted = m; }
  /** Browsers only allow sound after a tap, so this is called from tap handlers. */
  unlock() {
    if (!this.ctx) { try { this.ctx = new AudioContext(); } catch { return; } this.master = this.ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.9; this.master.connect(limiter(this.ctx)); }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }
  get on() { return !this.muted && this.ctx?.state === 'running'; }
  toggle() { this.muted = !this.muted; this.unlock(); this.master?.gain.setTargetAtTime(this.muted ? 0 : 0.9, this.ctx!.currentTime, 0.03); try { localStorage.setItem('dig.muted', this.muted ? '1' : '0'); } catch { /* private mode */ } return !this.muted; }
  play(b: Beats, water: boolean, from = 0) { this.stop(); if (this.ctx?.state === 'running' && this.master) this.dig = scheduleDig(this.ctx, this.master, this.ctx.currentTime, b, water, from); }
  stop() { this.dig?.stop(); this.dig = undefined; }
  tick() { const c = this.ctx; if (!this.on || !c || !this.master) return; const o = c.createOscillator(), g = c.createGain(); o.frequency.value = 880; g.gain.setValueAtTime(0.05, c.currentTime); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.07); o.connect(g).connect(this.master); o.start(); o.stop(c.currentTime + 0.08); }
}

/** Used only by scripts/record.mjs. */
export async function renderDig(b: Beats, water: boolean, seconds: number, startAt: number) {
  const ctx = new OfflineAudioContext(2, 48000 * seconds, 48000), g = ctx.createGain(); g.gain.value = 0.9; g.connect(limiter(ctx)); scheduleDig(ctx, g, startAt, b, water); return ctx.startRendering();
}
