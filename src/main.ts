import './style.css';
import { Cities, coords, dig as findOther, type City, type CityFile, type Named, type Point, type Poly, type Result, type World } from './geo';
import { again, get } from './net';
import { Sound } from './sound';
import type { Stage } from './stage';
import { CALM, FULL, LAYERS, layerAt } from './timeline';
import { about, headline, num, roast, where } from './words';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const BASE = import.meta.env.BASE_URL, SITE = 'https://play.divyanshupatel.com/dig', body = document.body;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, wide = matchMedia('(min-width: 860px)'), phone = matchMedia('(pointer: coarse)').matches || innerWidth < 700;
const input = $<HTMLInputElement>('city'), list = $('matches'), note = $('note'), sound = new Sound();
let stage: Stage | undefined, result: Result | undefined, card: Promise<File> | undefined, view: 'home' | 'dig' | 'result' = 'home', turn = 0;

// ---------- data, loaded once and only when useful ----------
const json = async <T,>(f: string): Promise<T> => { return JSON.parse(await (await get(`${BASE}data/${f}.json`)).text()); };
const once = <T,>(make: () => Promise<T>) => { let p: Promise<T> | undefined; return () => (p ??= make().catch((e) => { p = undefined; throw e; })); };
const getCities = once(async () => new Cities(await json<CityFile>('cities')));
const getCountries = once(() => json<Named[]>('countries'));
const getWorld = once(async (): Promise<World> => { const [cities, land, islets, marine] = await Promise.all([getCities(), json<Poly[]>('land'), json<Poly[]>('islets'), json<Named[]>('marine')]); return { cities, land, islets, marine, countries: getCountries }; });

// ---------- views ----------
function show(v: typeof view) {
  view = v; body.dataset.view = v; $('home').hidden = v !== 'home'; $('trip').hidden = v !== 'dig'; $('result').hidden = v !== 'result'; layout();
}
function layout() {
  if (!stage) return;
  const w = innerWidth, h = innerHeight, typing = body.classList.contains('typing'), L = stage.layout;
  if (wide.matches) { L.idle = { x: 0.2, y: 0, fit: 1.08 }; L.dig = { x: 0, y: -0.09, fit: 1.42 }; L.done = { x: 0.2, y: 0, fit: 1.12 }; }
  else {
    // Centre the globe in the space the text leaves free.
    const free = (id: string) => { const r = $(id).getBoundingClientRect(); return r.height ? r.top : h * 0.5; };
    const place = (id: string, big: number) => { const top = 52, room = Math.max(120, free(id) - top), size = Math.min(w * big, room * 1.02), n = Math.min(w, h); return { x: 0, y: (top + room / 2) / h - 0.5, fit: n / size }; };
    if (view === 'home') L.idle = typing ? place('find', 0.8) : place('home', 1);
    L.dig = { x: 0, y: -0.07, fit: Math.max(1.02, w / (h * 0.62)) };
    if (view === 'result') L.done = place('result', 1);
  }
}
function size() { stage?.resize(innerWidth, innerHeight); layout(); }

// ---------- search ----------
let found: City[] = [], active = 0, ask = 0;
async function search() {
  const q = input.value.trim(), id = ++ask; note.textContent = '';
  if (!q) { draw([]); return; }
  const c = await getCities().catch(() => null);
  if (id !== ask) return;
  if (!c) { note.textContent = 'City list did not load. Check your connection and try again.'; return; }
  const hits = c.search(q, wide.matches ? 5 : 3); draw(hits);
  if (!hits.length) note.textContent = `No city called “${q}”. Try a bigger one nearby.`;
}
function draw(hits: City[]) {
  found = hits; active = 0; list.hidden = !hits.length; input.setAttribute('aria-expanded', String(!!hits.length));
  list.replaceChildren(...hits.map((c, i) => { const li = document.createElement('li'), s = document.createElement('span'); li.id = `m${i}`; li.role = 'option'; li.append(c.name); s.textContent = c.country; li.append(s); li.onpointerdown = (e) => e.preventDefault(); li.onclick = () => go(c, c.name); li.onpointerenter = (e) => e.pointerType === 'mouse' && mark(i); return li; }));
  mark(0); layout();
}
function mark(i: number) { active = i; [...list.children].forEach((li, k) => li.setAttribute('aria-selected', String(k === i))); if (found[i]) input.setAttribute('aria-activedescendant', `m${i}`); else input.removeAttribute('aria-activedescendant'); stage?.point(found[i] ?? null); }
input.oninput = () => { void search(); };
input.onfocus = () => { body.classList.add('typing'); void getWorld().catch(() => {}); layout(); };
input.onblur = () => { if (!input.value) body.classList.remove('typing'); layout(); };
input.onkeydown = (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (found.length) { mark((active + (e.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length); sound.tick(); } }
  else if (e.key === 'Escape') { input.value = ''; draw([]); input.blur(); }
};
$<HTMLFormElement>('find').onsubmit = async (e) => { e.preventDefault(); sound.unlock(); await search(); if (found[active]) void go(found[active], found[active].name); else input.focus(); };

// ---------- location ----------
const locate = $<HTMLButtonElement>('locate'), locateText = locate.querySelector('span')!;
locate.onclick = () => {
  sound.unlock(); note.textContent = ''; const fail = (m: string) => { locate.disabled = false; locateText.textContent = 'Use my location'; note.textContent = m; input.focus(); };
  if (!navigator.geolocation) return fail('This browser cannot share a location. Type your city instead.');
  locate.disabled = true; locateText.textContent = 'Finding you…'; void getWorld().catch(() => {});
  navigator.geolocation.getCurrentPosition((p) => { locate.disabled = false; locateText.textContent = 'Use my location'; void go({ lat: p.coords.latitude, lon: p.coords.longitude }); },
    (e) => fail(e.code === 1 ? 'Location is off for this site. Type your city instead.' : 'Could not find you. Type your city instead.'), { timeout: 9000, maximumAge: 6e5 });
};

// ---------- the dig ----------
const round = (p: Point) => `${+p.lat.toFixed(1)},${+p.lon.toFixed(1)}`;
// Kept after the # so browsers never send it to any server.
const link = (r: Result) => `${SITE}#${round(r.from)}${/^near |°/.test(r.fromName) ? '' : ',' + encodeURIComponent(r.fromName)}`;
const labels = LAYERS.map((l) => { const s = document.createElement('span'), d = document.createElement('small'); s.textContent = l.name; d.textContent = l.from ? `${num(l.from)} to ${num(l.to)} km` : `0 to ${l.to} km`; s.append(d); $('labels').append(s); return s; });
const SPOTS = [[0.56, 0.815], [0.42, 0.62], [0.25, 0.36], [0.21, 0.04]];
const hideLabels = () => labels.forEach((l) => (l.style.opacity = '0'));

let busy = false;
async function go(from: Point, hint?: string) {
  if (busy || view === 'dig') return;
  busy = true; note.textContent = ''; input.blur(); const slow = setTimeout(() => ($('wait').hidden = false), 500);
  try {
    const [r] = await Promise.all([getWorld().then((w) => findOther(from, w, hint)), ready]);
    clearTimeout(slow); $('wait').hidden = true; result = r; card = undefined; turn = 0; body.classList.remove('typing'); input.value = ''; draw([]);
    history.replaceState(null, '', `#${link(r).split('#')[1]}`);
    if (!stage) { finish(); return; }
    show('dig'); $('trip').focus({ preventScroll: true });
    $('live').textContent = `Digging down from ${r.fromName}.`;
    sound.play(calm ? CALM : FULL, r.water);
    const layer = $('layer'), depth = $('depth'); let last = -1;
    if (calm) { body.classList.add('cutting'); setTimeout(() => body.classList.remove('cutting'), 140); }
    stage.point(null);
    stage.dig(from, r.water, calm, {
      tick(t, y, b) {
        if (calm && t > b.exit - 0.12 && t < b.exit + 0.1) body.classList.add('cutting'); else if (calm && t > b.exit + 0.1) body.classList.remove('cutting');
        const done = (1 - Math.max(-1, Math.min(1, y))) / 2, i = t > b.exit ? 0 : layerAt(Math.max(-1, Math.min(1, y)));
        depth.textContent = num(done * r.km);
        if (i !== last) { layer.textContent = t > b.exit ? 'Breakthrough!' : LAYERS[i].name; last = i; if (!calm && t > b.land && t < b.exit) navigator.vibrate?.(12); }
        if (t > b.exit) layer.textContent = 'Breakthrough!';
        labels.forEach((l, k) => { const [x, yy] = SPOTS[k], p = stage!.facePoint(x, yy); l.style.transform = `translate(${Math.min(p.x, innerWidth - l.offsetWidth - 8)}px,${p.y}px) translateY(-50%)`; l.style.opacity = String(Math.max(0, Math.min(1, (p.open - 0.8) * 5)) * (k === i && y > 0 ? 1 : 0.82)); });
      },
      exit() { navigator.vibrate?.([70, 40, 160]); hideLabels(); },
      end: finish,
    });
  } catch { note.textContent = 'The map data did not load. Check your connection and try again.'; }
  finally { busy = false; clearTimeout(slow); $('wait').hidden = true; }
}
function skip() { if (view !== 'dig' || !stage) return; stage.skip(); hideLabels(); sound.play(calm ? CALM : FULL, result!.water, (calm ? CALM : FULL).exit - 0.02); }
$('skip').onclick = (e) => { e.stopPropagation(); skip(); };
addEventListener('pointerup', (e) => { if (view === 'dig' && performance.now() - digStart() > 500 && !(e.target as Element).closest('header, #skip')) skip(); });
let started = 0; const digStart = () => started;
new MutationObserver(() => { if (body.dataset.view === 'dig') started = performance.now(); }).observe(body, { attributeFilter: ['data-view'] });

function count(el: HTMLElement, to: number, text: (n: number) => string, ms = 1300) {
  if (calm) { el.textContent = text(to); return; }
  const t0 = performance.now(), r = result; const step = () => { const x = Math.min(1, (performance.now() - t0) / ms); el.textContent = text(to * (1 - (1 - x) ** 4)); if (x < 1 && r === result) requestAnimationFrame(step); }; step();
}
function finish() {
  const r = result!; hideLabels(); body.classList.remove('cutting');
  $('from').textContent = `You dug from ${r.fromName} and came out ${where(r)}`; $('place').textContent = r.place.replace(/^the /, 'The '); $('roast').textContent = roast(r, turn);
  $('near-label').textContent = r.water ? 'Nearest land' : 'Exit point'; $('near-city').textContent = `${r.city.name}, ${r.city.country}${r.kind === 'city' ? '' : ` (${about(r.cityKm)} km)`}`;
  const shareable = !!navigator.canShare && phone; body.classList.toggle('no-share', !shareable);
  $<HTMLAnchorElement>('post').href = `https://x.com/intent/post?${new URLSearchParams({ text: `${headline(r)}\n\nWhat's on the other side of you?`, url: link(r) })}`;
  $('live').textContent = `You dug from ${r.fromName} and came out ${where(r)} ${r.place}. You dug ${num(r.km)} kilometres. ${r.water ? `The nearest land is ${about(r.landKm)} kilometres away. ` : ''}The nearest city is ${r.city.name}, ${r.city.country}, ${about(r.cityKm)} kilometres away. ${roast(r, turn)}`;
  show('result'); $('place').focus({ preventScroll: true });
  count($('dug'), r.km, num); if (r.water) count($('near'), r.landKm, (n) => (n < 10 && r.landKm >= 10 ? '0 km' : `${about(n)} km`)); else $('near').textContent = coords(r.to);
  setTimeout(() => { if (view === 'result' && r === result) void getCard().catch(() => {}); }, 1700);
}

// ---------- sharing ----------
const getCard = () => (card ??= (async () => { const r = result!; if (!stage) throw new Error('no 3D'); const { makeCard } = await again(() => import('./card')); return new File([await makeCard(stage, r, SITE.replace('https://', ''))], 'dig-through-earth.png', { type: 'image/png' }); })().catch((e) => { card = undefined; throw e; }));
const flash = (id: string, text: string) => { const b = $(id), old = (b.dataset.text ??= b.textContent!); b.textContent = text; $('live').textContent = text; setTimeout(() => (b.textContent = old), 1800); };
$('save').onclick = async () => { try { const f = await getCard(), a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); flash('save', 'Saved'); } catch { flash('save', 'Could not make it'); } };
$('copy').onclick = async () => { try { await navigator.clipboard.writeText(link(result!)); flash('copy', 'Link copied'); } catch { prompt('Copy this link', link(result!)); } };
$('share').onclick = async () => {
  const r = result!, text = `${headline(r)}\n${link(r)}`;
  try { const files = [await getCard()]; await navigator.share(navigator.canShare({ files }) ? { files, text } : { text: headline(r), url: link(r) }); }
  catch (e) { if ((e as Error).name !== 'AbortError') $('copy').click(); }
};
function home() { sound.stop(); result = undefined; history.replaceState(null, '', location.pathname); stage?.reset(); show('home'); }
$('again').onclick = () => { home(); input.focus(); };
document.querySelector<HTMLAnchorElement>('.mark')!.onclick = (e) => { e.preventDefault(); home(); };

// ---------- sound ----------
const speaker = $('sound'); const paint = () => { const on = !sound.muted; speaker.setAttribute('aria-pressed', String(on)); speaker.title = on ? 'Sound is on' : 'Sound is off'; };
speaker.onclick = () => { sound.toggle(); paint(); };
addEventListener('pointerdown', (e) => { if (!(e.target as Element).closest('#sound')) sound.unlock(); }, { capture: true });
addEventListener('keydown', (e) => { if (!(e.target as Element).closest('#sound')) sound.unlock(); if (view === 'dig' && e.key === 'Escape') skip(); });
paint();

// ---------- start ----------
const shared = () => { const m = /^#(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:,(.{1,80}))?$/.exec(location.hash); if (!m || Math.abs(+m[1]) > 90 || Math.abs(+m[2]) > 180) return null; let name: string | undefined; try { name = m[3] && decodeURIComponent(m[3]); } catch { /* broken link text */ } return { p: { lat: +m[1], lon: +m[2] }, name }; };
const ready = (async () => {
  const { Stage } = await again(() => import('./stage'));
  const canvas = $<HTMLCanvasElement>('space'); stage = new Stage(canvas, phone); size();
  let x = 0, y = 0, held = false;
  canvas.onpointerdown = (e) => { held = true; x = e.clientX; y = e.clientY; }; addEventListener('pointerup', () => (held = false)); addEventListener('pointercancel', () => (held = false));
  addEventListener('pointermove', (e) => { if (held) { stage!.drag(e.clientX - x, e.clientY - y); x = e.clientX; y = e.clientY; } });
  let last = performance.now(); const loop = (t: number) => { stage!.frame(Math.max(0, t - last) / 1000); last = t; requestAnimationFrame(loop); }; requestAnimationFrame(loop);
  await new Promise<void>((ok) => { stage!.textures(BASE, ok).then(() => body.classList.add('sharp')).catch(() => ok()); }); body.classList.add('ready');
})().catch(() => { body.classList.add('ready'); stage = undefined; note.textContent = 'This device cannot draw the 3D Earth, but the answer still works.'; });
addEventListener('resize', size); document.fonts.ready.then(layout);
addEventListener('hashchange', () => { const s = shared(); if (s && view !== 'dig') void go(s.p, s.name); });
show('home');
const first = shared();
if (first) { $('home').hidden = true; void getWorld().catch(() => {}); void go(first.p, first.name).then(() => { if (view === 'home') show('home'); }); }
else void ready.then(() => setTimeout(() => void getWorld().catch(() => {}), 1200));
