// Saves real share cards, the link preview image and the touch icon. Usage: node scripts/cards.mjs <url>
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), url = process.argv[2];
if (!process.argv[3]) for (const [name, hash] of [['chennai', '13.1,80.3,Chennai'], ['madrid', '40.4,-3.7,Madrid'], ['singapore', '1.3,103.9,Singapore']]) {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); await p.goto(url); await p.waitForSelector('body.sharp', { timeout: 60000 }); await p.evaluate((h) => { location.hash = h; }, hash); await p.waitForSelector('body[data-view=result]', { timeout: 30000 });
  const [d] = await Promise.all([p.waitForEvent('download'), p.click('#save')]); await d.saveAs(`docs/cards/${name}.png`); console.log(name, await p.innerText('#place')); await p.close();
}
const img = `data:image/png;base64,${readFileSync('docs/cards/chennai.png').toString('base64')}`, p = await b.newPage({ viewport: { width: 1200, height: 675 } });
await p.goto(url); await p.evaluate(() => document.fonts.load('800 80px "Bricolage Grotesque Variable"'));
await p.evaluate((img) => { document.body.replaceChildren(); document.body.removeAttribute('data-view'); document.body.innerHTML = `<div style="position:fixed;inset:0;z-index:9;background:#030303 url(${img}) 0 0/1200px"><div style="position:absolute;inset:0 560px 0 0;background:linear-gradient(90deg,#030303 82%,transparent)"></div><div style="position:absolute;left:56px;top:0;bottom:0;width:520px;display:flex;flex-direction:column;justify-content:center"><div style="font-size:86px;line-height:.97;font-weight:800;letter-spacing:-.035em">What’s on<br>the other<br>side of you?</div><div style="margin-top:26px;font-size:27px;color:#cfc8c1;line-height:1.3">Drill through the planet.<br>Most people need a boat.</div></div></div>`; }, img);
await p.waitForTimeout(400); await p.screenshot({ path: 'public/og.jpg', type: 'jpeg', quality: 88 });
await p.setViewportSize({ width: 180, height: 180 }); await p.evaluate((s) => { document.body.innerHTML = `<div style="position:fixed;inset:0;z-index:9;background:#07080f">${s.replace('rx="15"', '')}</div>`; }, readFileSync('public/icon.svg', 'utf8')); await p.screenshot({ path: 'public/icon-180.png' });
await b.close();
