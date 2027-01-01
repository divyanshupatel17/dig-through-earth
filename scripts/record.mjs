// Records docs/demo.mp4: the real app on a phone screen, one frame at a time, with its own sound.
// Usage: node scripts/record.mjs <dev server url> <temp folder> [city]   (needs ffmpeg and "npm run dev")
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
const [url, tmp, city = 'chennai'] = process.argv.slice(2), dir = `${tmp}/frames`, FPS = 30;
rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 412, height: 732 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true }), p = await ctx.newPage();
await p.goto(url); await p.waitForSelector('body.sharp', { timeout: 60000 }); await p.waitForTimeout(1500);
await p.evaluate(() => {
  const d = document.createElement('div'); d.id = 'touch'; d.style.cssText = 'position:fixed;z-index:99;width:44px;height:44px;margin:-22px;border-radius:50%;background:#ffffff59;border:2px solid #fff;pointer-events:none;opacity:0'; document.body.append(d);
  const seen = new WeakMap(); window.stepCss = (ms) => { for (const a of document.getAnimations()) { const t = (seen.get(a) ?? 0) + ms; seen.set(a, t); a.pause(); const end = a.effect.getComputedTiming().endTime; if (t >= end) a.finish(); else a.currentTime = t; } };
  window.touch = (x, y, o) => { d.style.left = x + 'px'; d.style.top = y + 'px'; d.style.opacity = o; d.style.transform = `scale(${1.35 - o * 0.35})`; };
});
await p.clock.install(); await p.clock.pauseAt(new Date(Date.now() + 500));
let n = 0, digAt = -1; const step = async (sec) => { for (let i = 0; i < Math.round(sec * FPS); i++) { await p.clock.runFor(n % 3 ? 33 : 34); await p.evaluate(() => window.stepCss(33.34)); if (digAt < 0 && (await p.evaluate(() => document.body.dataset.view)) === 'dig') digAt = n / FPS; await p.screenshot({ path: `${dir}/${String(n++).padStart(4, '0')}.jpg`, type: 'jpeg', quality: 94 }); } };
const tap = async (sel) => { const r = await p.locator(sel).first().boundingBox(), x = Math.min(r.x + r.width / 2, 200), y = r.y + r.height / 2; for (const o of [0.3, 0.7, 1]) { await p.evaluate(([x, y, o]) => window.touch(x, y, o), [x, y, o]); await step(1 / FPS); } await p.locator(sel).first().tap(); await p.waitForTimeout(60); for (const o of [1, 0.6, 0]) { await p.evaluate(([x, y, o]) => window.touch(x, y, o), [x, y, o]); await step(1 / FPS); } };
await step(1.5); await tap('#city');
for (const c of city) { await p.keyboard.type(c); await p.waitForTimeout(40); await step(0.1); }
await step(1.1); await tap('#m0'); await p.waitForTimeout(500); await step(6.9 + 4.6);
await p.clock.resume();
const wav = await p.evaluate(async ([secs, at]) => {
  const { renderDig } = await import('/dig/src/sound.ts'), { FULL } = await import('/dig/src/timeline.ts'); const a = await renderDig(FULL, true, Math.ceil(secs), at), L = a.getChannelData(0), R = a.getChannelData(1), o = new DataView(new ArrayBuffer(44 + L.length * 4)), s = (i, t) => [...t].forEach((c, k) => o.setUint8(i + k, c.charCodeAt(0)));
  s(0, 'RIFF'); o.setUint32(4, 36 + L.length * 4, true); s(8, 'WAVEfmt '); o.setUint32(16, 16, true); o.setUint16(20, 1, true); o.setUint16(22, 2, true); o.setUint32(24, 48000, true); o.setUint32(28, 192000, true); o.setUint16(32, 4, true); o.setUint16(34, 16, true); s(36, 'data'); o.setUint32(40, L.length * 4, true);
  for (let i = 0; i < L.length; i++) { o.setInt16(44 + i * 4, Math.max(-1, Math.min(1, L[i])) * 32767, true); o.setInt16(46 + i * 4, Math.max(-1, Math.min(1, R[i])) * 32767, true); }
  let t = ''; const u = new Uint8Array(o.buffer); for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(t);
}, [n / FPS, digAt]);
writeFileSync(`${tmp}/dig.wav`, Buffer.from(wav, 'base64')); await b.close();
execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(FPS), '-i', `${dir}/%04d.jpg`, '-i', `${tmp}/dig.wav`, '-vf', 'scale=1080:1920:flags=lanczos:in_range=full:out_range=tv:out_color_matrix=bt709,setsar=1,format=yuv420p', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', 'docs/demo.mp4']);
console.log('frames', n, 'seconds', n / FPS, 'dig starts at', digAt);
