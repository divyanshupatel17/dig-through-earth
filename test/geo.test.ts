import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Cities, antipode, dig, distanceKm, inPolys, tunnelKm, wrapLon, type World } from '../src/geo';

const load = (f: string) => JSON.parse(readFileSync(new URL(`../public/data/${f}.json`, import.meta.url), 'utf8'));
const world: World = { cities: new Cities(load('cities')), land: load('land'), islets: load('islets'), marine: load('marine'), countries: async () => load('countries') };
const city = (q: string) => world.cities.search(q)[0];

describe('antipode', () => {
  it('flips latitude and moves longitude half way round', () => expect(antipode({ lat: 13.08, lon: 80.27 })).toEqual({ lat: -13.08, lon: expect.closeTo(-99.73, 6) }));
  it('maps the North Pole to the South Pole', () => expect(antipode({ lat: 90, lon: 0 }).lat).toBe(-90));
  it('wraps at the date line', () => {
    expect(antipode({ lat: 0, lon: 180 }).lon).toBe(0);
    expect(antipode({ lat: 0, lon: -180 }).lon).toBe(0);
    expect(antipode({ lat: 0, lon: 0 }).lon).toBe(-180);
    expect(antipode({ lat: 5, lon: 179.5 }).lon).toBeCloseTo(-0.5);
    expect(antipode({ lat: 5, lon: -179.5 }).lon).toBeCloseTo(0.5);
    for (const l of [-540, -181, 181, 359, 720]) { expect(wrapLon(l)).toBeGreaterThanOrEqual(-180); expect(wrapLon(l)).toBeLessThan(180); }
  });
  it('comes back when you dig twice', () => { const p = { lat: 28.6, lon: 77.2 }, b = antipode(antipode(p)); expect(b.lat).toBeCloseTo(p.lat); expect(b.lon).toBeCloseTo(p.lon); });
});

describe('distance', () => {
  it('uses the real shape of the Earth', () => { expect(tunnelKm(0)).toBeCloseTo(12756.3, 0); expect(tunnelKm(90)).toBeCloseTo(12713.5, 0); });
});

describe('land and water', () => {
  it.each([['Paris', 48.85, 2.35, true], ['mid Pacific', 0, -140, false], ['Caspian Sea', 42, 50.5, false], ['South Pole', -90, 0, true], ['North Pole', 90, 0, false], ['Fiji side of the date line', -16.6, 179.3, true]])('%s', (_, lat, lon, land) => expect(inPolys({ lat, lon }, world.land)).toBe(land));
});

describe('nearest city', () => {
  it('matches a full scan at hard spots', () => {
    for (const p of [{ lat: 0, lon: 179.9 }, { lat: 0, lon: -179.9 }, { lat: 89, lon: 10 }, { lat: -89, lon: 0 }, { lat: -40, lon: -100 }, { lat: 51, lon: 7 }]) {
      let best = Infinity;
      for (let i = 0; i < world.cities.size; i++) best = Math.min(best, distanceKm(p, world.cities.get(i)));
      expect(world.cities.nearest(p).km).toBeCloseTo(best, 1);
    }
  });
});

describe('search', () => {
  it.each([['chenn', 'Chennai'], ['Chenai', 'Chennai'], ['madras', 'Chennai'], ['bombay', 'Mumbai'], ['new yrok city', 'New York City'], ['sao pau', 'São Paulo'], ['london', 'London'], ['delhi', 'Delhi'], ['madird', 'Madrid']])('%s finds %s', (q, n) => expect(city(q).name).toBe(n));
  it('returns nothing for nonsense', () => expect(world.cities.search('zzxqwv')).toEqual([]));
});

describe('digs', () => {
  it('Chennai comes out in the Pacific Ocean', async () => { const r = await dig({ lat: 13.08, lon: 80.27 }, world); expect(r.fromName).toBe('Chennai'); expect(r.water).toBe(true); expect(r.place).toContain('Pacific Ocean'); });
  it('Madrid comes out on land by Weber, New Zealand', async () => {
    const r = await dig({ lat: 40.4165, lon: -3.7026 }, world);
    expect(r.water).toBe(false); expect(r.place).toBe('New Zealand'); expect(r.city.country).toBe('New Zealand');
    expect(distanceKm(r.to, { lat: -40.4, lon: 176.33 })).toBeLessThan(15); // Weber
    expect(distanceKm(r.to, { lat: -36.85, lon: 174.76 })).toBeLessThan(450); // Auckland, same island
  });
  it.each([
    ['London', 51.508, -0.126, -49.68, 178.77], // the Antipodes Islands, named for exactly this
    ['Delhi', 28.652, 77.231, -26.47, -105.36], // Salas y Gómez
    ['Mumbai', 19.073, 72.883, -26.47, -105.36],
  ])('%s measures to islands the land map leaves out', async (_, lat, lon, y, x) => {
    const r = await dig({ lat, lon }, world);
    expect(Math.abs(r.landKm - distanceKm(r.to, { lat: y, lon: x }))).toBeLessThan(15);
  });
  it('the North Pole comes out in Antarctica', async () => { const r = await dig({ lat: 90, lon: 0 }, world); expect(r.kind).toBe('antarctica'); expect(r.place).toBe('Antarctica'); });
  it('keeps the shared name only when it is a real city nearby', () => { expect(world.cities.label({ lat: 13.1, lon: 80.3 }, 'Chennai')).toBe('Chennai'); expect(world.cities.label({ lat: 13.1, lon: 80.3 }, 'Hacked text')).toBe('Chennai'); });
  it('prints the report', async () => {
    for (const q of ['Chennai', 'Mumbai', 'Delhi', 'New York City', 'London', 'Madrid', 'Singapore', 'Taipei', 'Bogota', 'Xinghua', 'Honolulu', 'Santiago']) {
      const c = city(q), r = await dig(c, world, c.name);
      console.log(`${r.fromName} -> ${r.place} [${r.kind}] ${r.to.lat.toFixed(2)},${r.to.lon.toFixed(2)} dug ${r.km.toFixed(0)} land ${r.landKm.toFixed(0)} city ${r.city.name}, ${r.city.country} ${r.cityKm.toFixed(0)} km`);
    }
  });
});
