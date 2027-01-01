// Steps the app frame by frame with a fake clock and takes screenshots.
// Usage: node scripts/shots.mjs <url> <outDir> <phone|desk> <lat,lon,Name>
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const [url, out, size = 'phone', hash = '13.1,80.3,Chennai'] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext(size === 'phone' ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 810 } });
const p = await ctx.newPage(); p.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log('console:', m.text().slice(0, 600))); p.on('pageerror', (e) => console.log('pageerror:', e.message));
await p.goto(url); await p.waitForSelector('body.sharp', { timeout: 40000 });
console.log(await p.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'); const e = g.getExtension('WEBGL_debug_renderer_info'); return g.getParameter(e.UNMASKED_RENDERER_WEBGL); }));
await p.waitForTimeout(1200); const shot = (n) => p.screenshot({ path: `${out}/${size}-${n}.png` });
await shot('00-home');
await p.click('#city'); await p.keyboard.type('chenn', { delay: 40 }); await p.waitForTimeout(1900); await shot('01-type');
await p.keyboard.press('Escape'); await p.waitForTimeout(300);
await p.clock.install(); await p.clock.pauseAt(new Date(Date.now() + 1000));
await p.evaluate((h) => { location.hash = h; }, hash); await p.waitForFunction(() => document.body.dataset.view === 'dig', null, { polling: 100 });
let t = 0; for (const at of [0.9, 1.4, 1.9, 2.6, 3.4, 4.3, 4.95, 5.3, 5.55, 5.9, 6.5, 9.5]) { while (t < at) { await p.clock.runFor(40); t += 0.04; } await p.waitForTimeout(60); await shot(`t${at.toFixed(2)}`); }
await p.clock.resume(); await p.waitForTimeout(2500); await shot('zz-result');
const [d] = await Promise.all([p.waitForEvent('download'), p.click('#save')]); await d.saveAs(`${out}/${size}-card.png`);
await b.close();
