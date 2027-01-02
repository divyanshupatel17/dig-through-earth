// Turns the raw public data into small files in public/data.
// Usage: node scripts/build-geo.mjs <folder with cities15000.txt, countryInfo.txt, land.json, countries.json, marine.json>
// Then: node scripts/build-islets.mjs <folder with ne_10m_land.geojson, ne_10m_minor_islands.geojson>
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const raw = process.argv[2] ?? 'raw';
const out = new URL('../public/data/', import.meta.url);
mkdirSync(out, { recursive: true });
const read = (f) => readFileSync(`${raw}/${f}`, 'utf8');
const save = (f, d) => { const s = JSON.stringify(d); writeFileSync(new URL(f, out), s); console.log(f, (s.length / 1024).toFixed(0), 'KB'); };

// Cities: parallel arrays, biggest first, coordinates in 1/1000 degree.
const names = Object.fromEntries(read('countryInfo.txt').split('\n').filter((l) => l && l[0] !== '#').map((l) => { const c = l.split('\t'); return [c[0], c[4]]; }));
const rows = read('cities15000.txt').split('\n').filter(Boolean).map((l) => l.split('\t'))
  .filter((c) => !['PPLX', 'PPLH', 'PPLQ', 'PPLW', 'PPLCH'].includes(c[7])) // no districts or abandoned places
  .map((c) => ({ name: c[1], ascii: c[2], alt: c[3], lat: +c[4], lon: +c[5], cc: c[8], pop: +c[14] }))
  .sort((a, b) => b.pop - a.pop);
const codes = [...new Set(rows.map((r) => r.cc))].sort();
const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// Old and local Latin names for big cities, so "Bombay" and "Madras" work.
const alts = {};
rows.forEach((r, i) => {
  if (r.pop < 400000) return;
  const a = [...new Set(r.alt.split(',').filter((x) => /^[A-Za-z][A-Za-z .'-]{3,24}$/.test(x)).map(plain))].filter((x) => !x.startsWith(plain(r.ascii).slice(0, 4))).slice(0, 40);
  if (a.length) alts[i] = a.join('|');
});
save('cities.json', {
  n: rows.map((r) => r.name), c: rows.map((r) => codes.indexOf(r.cc)), p: rows.map((r) => Math.round(r.pop / 1000)),
  y: rows.map((r) => Math.round(r.lat * 1000)), x: rows.map((r) => Math.round(r.lon * 1000)),
  codes, countries: codes.map((c) => names[c] ?? c), alts,
});

// Polygons: flat rings in 1/100 degree (about 1 km), which is finer than the 1:50m source.
const polys = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);
const ring = (r) => { const o = []; let px, py; for (const [x, y] of r) { const a = Math.round(x * 100), b = Math.round(y * 100); if (a !== px || b !== py) o.push(a, b); px = a; py = b; } return o; };
const pack = (g) => polys(g).map((p) => p.map(ring).filter((r) => r.length >= 8)).filter((p) => p.length);
save('land.json', JSON.parse(read('land.json')).features.flatMap((f) => pack(f.geometry)));
// Countries are only loaded when the exit is on land.
save('countries.json', JSON.parse(read('countries.json')).features.map((f) => ({ n: f.properties.NAME_LONG, p: pack(f.geometry) })));
const title = (s) => s.toLowerCase().replace(/(^|[\s-])\w/g, (m) => m.toUpperCase()).replace(/ Of /g, ' of ').replace(/ And /g, ' and ');
save('marine.json', JSON.parse(read('marine.json')).features.filter((f) => f.properties.name && !['reef', 'generic'].includes(f.properties.featurecla)).map((f) => {
  const n = f.properties.name; return { n: n === n.toUpperCase() ? title(n) : n, k: f.properties.featurecla, p: pack(f.geometry) };
}));
