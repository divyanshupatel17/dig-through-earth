// Islands that the 1:50m land map leaves out, from Natural Earth 1:10m. Used only for "nearest land".
// Usage: node scripts/build-islets.mjs <folder with ne_10m_land.geojson and ne_10m_minor_islands.geojson>
import { readFileSync, writeFileSync } from 'node:fs';
import { edgeKm, inPolys } from '../src/geo.ts';
const raw = process.argv[2] ?? 'raw', data = new URL('../public/data/', import.meta.url), land = JSON.parse(readFileSync(new URL('land.json', data), 'utf8'));
const out = [];
for (const f of ['ne_10m_land', 'ne_10m_minor_islands']) for (const { geometry: g } of JSON.parse(readFileSync(`${raw}/${f}.geojson`, 'utf8')).features) for (const [ring] of g.type === 'Polygon' ? [g.coordinates] : g.coordinates) {
  const p = { lat: ring[0][1], lon: ring[0][0] };
  if (inPolys(p, land) || edgeKm(p, land) < 8) continue; // already on the map, or too close to it to matter
  const step = Math.max(1, Math.ceil((ring.length - 1) / 12)), r = []; // 12 corners keep the shape within a few km
  for (let i = 0; i < ring.length - 1; i += step) r.push(Math.round(ring[i][0] * 100), Math.round(ring[i][1] * 100));
  out.push([[...r, r[0], r[1]]]);
}
const s = JSON.stringify(out); writeFileSync(new URL('islets.json', data), s); console.log('islets.json', out.length, 'islands', (s.length / 1024).toFixed(0), 'KB');
