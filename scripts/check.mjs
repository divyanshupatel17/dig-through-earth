// Real-time checks with real taps. Usage: node scripts/check.mjs <url>
import { chromium } from 'playwright';
const url = process.argv[2], b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const bad = []; const ok = (n, v, x = '') => { console.log(v ? 'ok  ' : 'FAIL', n, x); if (!v) bad.push(n); };
const open = async (o, hash = '', wait = 'body.ready') => { const c = await b.newContext({ ...phone, ...o }), p = await c.newPage(); p.errs = []; p.hits = []; p.on('pageerror', (e) => p.errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && p.errs.push(m.text())); p.on('request', (r) => p.hits.push(r.url())); await p.goto(url + hash); await p.waitForSelector(wait, { timeout: 30000 }); return p; };
const done = (p, t = 50000) => p.waitForSelector('body[data-view=result]', { timeout: t });
const text = (p, s) => p.locator(s).innerText();

{ const p = await open({ permissions: ['geolocation'], geolocation: { latitude: 13.08, longitude: 80.27 } }, '', 'body.sharp');
  await p.evaluate(() => { window.f = []; let l = performance.now(); const s = (t) => { window.f.push(t - l); l = t; requestAnimationFrame(s); }; requestAnimationFrame(s); });
  const t0 = Date.now(); await p.tap('#locate'); await done(p); const secs = (Date.now() - t0) / 1000;
  const f = await p.evaluate(() => window.f.sort((a, b) => a - b)); ok('location dig lands in the Pacific', /Pacific/.test(await text(p, '#place')), `${secs.toFixed(1)}s, frame median ${f[f.length >> 1].toFixed(1)} ms, p95 ${f[(f.length * 0.95) | 0].toFixed(1)} ms`);
  ok('name is Chennai', /Chennai/.test(await text(p, '#from')));
  const outside = p.hits.filter((u) => !u.startsWith(new URL(url).origin) && !/^(blob|data):/.test(u)); ok('no third-party requests', !outside.length, outside.join(' ')); ok('coordinates never in a request', !p.hits.some((u) => /13\.|80\.2/.test(u)));
  const href = await p.getAttribute('#post', 'href'); ok('X link', /x\.com\/intent\/post/.test(href) && /%2313.1%2C80.3/.test(href), decodeURIComponent(href).slice(0, 220));
  ok('address bar holds a rounded link', p.url().endsWith('#13.1,80.3,Chennai'), p.url());
  await p.tap('#again'); ok('try again opens search', await p.evaluate(() => document.activeElement.id === 'city')); await p.keyboard.type('madird'); await p.waitForSelector('#matches li'); await p.keyboard.press('Enter'); await p.waitForSelector('body[data-view=dig]'); await p.waitForTimeout(1500); await p.touchscreen.tap(195, 300); const s0 = Date.now(); await done(p); ok('typo search, tap to skip', /New Zealand/.test(await text(p, '#place')), `${Date.now() - s0} ms after skip`);
  ok('no page errors', !p.errs.length, p.errs.join(' | ')); }
await Promise.all([
  (async () => { const p = await open({}); await p.tap('#locate'); await p.waitForFunction(() => document.getElementById('note').textContent); ok('denied location falls back to search', await p.evaluate(() => document.activeElement.id === 'city'), await text(p, '#note')); })(),
  (async () => { const p = await open({ reducedMotion: 'reduce' }, '#19.1,72.9,Mumbai'); await done(p); ok('shared link replays, reduced motion', /Mumbai/.test(await text(p, '#from')), await text(p, '#place')); })(),
  (async () => { const p = await open({}, '#48.9,2.4,<b>Hacked</b>'); await done(p); ok('fake name in a link is ignored', /from Paris/.test(await text(p, '#from')), await text(p, '#from')); })(),
  (async () => { const c = await b.newContext(phone), p = await c.newPage(); const hung = new Set(); await p.route(/\.(json|webp)$/, (r) => { const u = r.request().url(); if (hung.has(u)) return r.continue(); hung.add(u); }); await p.goto(url + '#40.4,-3.7,Madrid'); await p.waitForSelector('#wait:not([hidden])', { timeout: 15000 }); await done(p, 45000); ok('recovers when every download stalls once', /New Zealand/.test(await text(p, '#place'))); })(),
  (async () => { const c = await b.newContext(phone), p = await c.newPage(); let n = 0; await p.route(/stage-.*\.js$/, (r) => (n++ ? r.continue() : r.abort('connectionreset'))); await p.goto(url); await p.waitForSelector('body.ready', { timeout: 30000 }); ok('3D code is fetched again after a reset', n > 1 && !(await text(p, '#note'))); })(),
  (async () => { const p = await open({}, '#999,5'); ok('broken link shows the home page', await p.isVisible('#home')); })(),
  (async () => { const p = await open({ viewport: { width: 320, height: 568 } }); const r = await p.evaluate(() => { const t = document.getElementById('title').getBoundingClientRect(), c = document.getElementById('city').getBoundingClientRect(); return { top: t.top, bottom: c.bottom, wide: document.documentElement.scrollWidth }; }); ok('fits a 320px phone', r.top > 50 && r.bottom < 568 && r.wide <= 320, JSON.stringify(r)); await p.screenshot({ path: process.argv[3] ?? 'small.png' }); })(),
]);
await b.close(); console.log(bad.length ? `${bad.length} FAILED` : 'ALL OK'); process.exit(bad.length ? 1 : 0);
