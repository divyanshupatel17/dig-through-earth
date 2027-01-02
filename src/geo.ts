// Pure geography. No DOM and no network, so every rule here is unit tested.
export type Point = { lat: number; lon: number };
export type Ring = number[]; // flat x,y pairs in 1/100 degree
export type Poly = Ring[]; // outer ring, then holes
export type Named = { n: string; k?: string; p: Poly[] };
export type CityFile = { n: string[]; c: number[]; p: number[]; y: number[]; x: number[]; codes: string[]; countries: string[]; alts: Record<string, string> };
export type City = Point & { id: number; name: string; country: string; code: string; pop: number };
export type Vec = [number, number, number];

const RAD = Math.PI / 180;
export const EARTH_KM = 6371.0088;

export const wrapLon = (lon: number) => { const w = ((((lon + 180) % 360) + 360) % 360) - 180; return w === 0 ? 0 : w; };
export const antipode = (p: Point): Point => ({ lat: p.lat === 0 ? 0 : -p.lat, lon: wrapLon(p.lon + 180) });

/** Same axes as a three.js sphere with an equirectangular texture. */
export const toVec = ({ lat, lon }: Point): Vec => { const c = Math.cos(lat * RAD); return [c * Math.cos(lon * RAD), Math.sin(lat * RAD), -c * Math.sin(lon * RAD)]; };

export function distanceKm(a: Point, b: Point) {
  const s = Math.sin(((b.lat - a.lat) * RAD) / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(((b.lon - a.lon) * RAD) / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** Straight line through the centre, on the WGS84 ellipsoid: longest at the equator, shortest at the poles. */
export function tunnelKm(lat: number) {
  const a = 6378.137, b = 6356.752314245, c = Math.cos(lat * RAD), s = Math.sin(lat * RAD);
  return 2 * Math.sqrt(((a * a * c) ** 2 + (b * b * s) ** 2) / ((a * c) ** 2 + (b * s) ** 2));
}

function inRing(x: number, y: number, r: Ring) {
  let inside = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const yi = r[i + 1], yj = r[j + 1];
    if (yi > y !== yj > y && x < ((r[j] - r[i]) * (y - yi)) / (yj - yi) + r[i]) inside = !inside;
  }
  return inside;
}
export function inPolys(p: Point, polys: Poly[]) {
  // Nudged off the exact pole and date line, where the map edge itself is the border.
  const x = Math.max(-17999.5, Math.min(17999.5, p.lon * 100)), y = Math.max(-8999.5, Math.min(8999.5, p.lat * 100));
  return polys.some((poly) => inRing(x, y, poly[0]) && !poly.slice(1).some((h) => inRing(x, y, h)));
}

function area(r: Ring) { let s = 0; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) s += r[j] * r[i + 1] - r[i] * r[j + 1]; return Math.abs(s / 2); }

/** Distance to the closest outline, measured on the sphere. Map edges (±180, pole) are not coast. */
export function edgeKm(p: Point, polys: Poly[]) {
  const [px, py, pz] = toVec(p);
  let best = -2;
  for (const poly of polys) for (const r of poly) {
    let a: Vec | null = null;
    for (let i = 0; i < r.length; i += 2) {
      const edge = Math.abs(r[i]) >= 17999 || r[i + 1] <= -8999;
      const b = toVec({ lat: r[i + 1] / 100, lon: r[i] / 100 });
      if (a && !edge) {
        const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = dx * dx + dy * dy + dz * dz;
        const t = l ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy + (pz - a[2]) * dz) / l)) : 0;
        const x = a[0] + dx * t, y = a[1] + dy * t, z = a[2] + dz * t;
        const d = (px * x + py * y + pz * z) / Math.sqrt(x * x + y * y + z * z);
        if (d > best) best = d;
      }
      a = edge ? null : b;
    }
  }
  return Math.acos(Math.max(-1, Math.min(1, best))) * EARTH_KM;
}

/** Smallest named area that holds the point, so "Tasman Sea" wins over "South Pacific Ocean". Falls back to the closest one. */
export function nameAt(p: Point, areas: Named[]) {
  let hit: Named | undefined, size = Infinity;
  for (const a of areas) {
    if (!inPolys(p, a.p)) continue;
    const s = a.p.reduce((t, q) => t + area(q[0]), 0);
    if (s < size) { size = s; hit = a; }
  }
  if (hit) return hit.n;
  let near = Infinity, name = '';
  for (const a of areas) { const d = edgeKm(p, a.p); if (d < near) { near = d; name = a.n; } }
  return name;
}

/** k-d tree on unit vectors: exact nearest city in microseconds, with no trouble at the poles or the date line. */
export class Cities {
  readonly size: number;
  private v: Float32Array;
  private tree: Int32Array;
  readonly d: CityFile;
  constructor(d: CityFile) {
    this.d = d;
    this.size = d.n.length;
    this.v = new Float32Array(this.size * 3);
    for (let i = 0; i < this.size; i++) this.v.set(toVec({ lat: d.y[i] / 1000, lon: d.x[i] / 1000 }), i * 3);
    this.tree = Int32Array.from({ length: this.size }, (_, i) => i);
    this.build(0, this.size, 0);
  }
  private build(lo: number, hi: number, axis: number) {
    if (hi - lo < 2) return;
    const mid = (lo + hi) >> 1;
    this.tree.subarray(lo, hi).sort((a, b) => this.v[a * 3 + axis] - this.v[b * 3 + axis]);
    this.build(lo, mid, (axis + 1) % 3);
    this.build(mid + 1, hi, (axis + 1) % 3);
  }
  get(id: number): City {
    const d = this.d;
    return { id, name: d.n[id], country: d.countries[d.c[id]], code: d.codes[d.c[id]], lat: d.y[id] / 1000, lon: d.x[id] / 1000, pop: d.p[id] * 1000 };
  }
  nearest(p: Point): { city: City; km: number } {
    const q = toVec(p);
    let best = Infinity, id = 0;
    const walk = (lo: number, hi: number, axis: number) => {
      if (lo >= hi) return;
      const mid = (lo + hi) >> 1, i = this.tree[mid], o = i * 3;
      const s = (this.v[o] - q[0]) ** 2 + (this.v[o + 1] - q[1]) ** 2 + (this.v[o + 2] - q[2]) ** 2;
      if (s < best) { best = s; id = i; }
      const d = q[axis] - this.v[o + axis], next = (axis + 1) % 3;
      if (d < 0) { walk(lo, mid, next); if (d * d < best) walk(mid + 1, hi, next); } else { walk(mid + 1, hi, next); if (d * d < best) walk(lo, mid, next); }
    };
    walk(0, this.size, 0);
    const city = this.get(id);
    return { city, km: distanceKm(p, city) };
  }
  /** What people call this place: the biggest city within reach, not the closest suburb. */
  label(p: Point, hint?: string): string {
    const h = hint && fold(hint);
    let biggest = -1;
    for (let i = 0; i < this.size; i++) { // sorted by population
      if (Math.abs(this.d.y[i] / 1000 - p.lat) > 0.4) continue;
      const c = this.get(i), km = distanceKm(p, c);
      if (h && km < 30 && fold(c.name) === h) return c.name;
      if (biggest < 0 && km < 25) { biggest = i; if (!h) break; }
    }
    if (biggest >= 0) return this.d.n[biggest];
    const n = this.nearest(p);
    return n.km < 100 ? `near ${n.city.name}` : coords(p);
  }
  private folded?: string[];
  search(text: string, limit = 5): City[] {
    const q = fold(text);
    if (!q) return [];
    this.folded ??= this.d.n.map(fold);
    const hits: { i: number; s: number }[] = [];
    const size = (i: number) => Math.log10(this.d.p[i] + 1);
    for (let i = 0; i < this.size; i++) {
      const n = this.folded[i];
      let s = n === q ? 9 : n.startsWith(q) ? 6 : n.includes(' ' + q) ? 4 : 0;
      const alt = this.d.alts[i];
      if (alt && s < 7) { const w = '|' + alt + '|'; if (w.includes(`|${q}|`)) s = Math.max(s, 7.5); else if (q.length > 2 && w.includes('|' + q)) s = Math.max(s, 4); }
      if (s) hits.push({ i, s: s + size(i) });
    }
    if (!hits.length && q.length > 3) { // typos
      const max = q.length > 6 ? 2 : 1;
      for (let i = 0; i < this.size; i++) {
        const n = this.folded[i];
        if (Math.abs(n.length - q.length) > max) continue;
        const e = edits(q, n, max);
        if (e <= max) hits.push({ i, s: 3 - e * 1.5 + size(i) });
      }
    }
    return hits.sort((a, b) => b.s - a.s).slice(0, limit).map((h) => this.get(h.i));
  }
}

export const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Edit distance where swapped letters count once; stops early above max. */
function edits(a: string, b: string, max: number) {
  let p2: number[] = [], p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i]; let low = i;
    for (let j = 1; j <= b.length; j++) {
      let v = Math.min(p[j] + 1, row[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1);
      row.push(v); if (v < low) low = v;
    }
    if (low > max) return 99;
    p2 = p; p = row;
  }
  return p[b.length];
}

export const coords = ({ lat, lon }: Point) => `${Math.abs(lat).toFixed(1)}°${lat < 0 ? 'S' : 'N'} ${Math.abs(lon).toFixed(1)}°${lon < 0 ? 'W' : 'E'}`;

export type Kind = 'ocean' | 'coast' | 'island' | 'land' | 'city' | 'antarctica';
export type Result = {
  from: Point; to: Point; fromName: string; kind: Kind; water: boolean;
  /** "the South Pacific Ocean", "New Zealand", "Xinghua, China" */
  place: string; km: number; landKm: number; city: City; cityKm: number;
};
/** `islets` are islands too small for the land map. They only count for the distance to land. */
export type World = { cities: Cities; land: Poly[]; islets: Poly[]; marine: Named[]; countries: () => Promise<Named[]> };

const withThe = (n: string) => (/^(the|golfo|bahía|baía)\b/i.test(n) ? n : /(ocean|sea|strait|channel|passage|gulf|bight|basin|trench)s?$|\bof\b|^(gulf|strait|bay) /i.test(n) ? `the ${n}` : n);
const COUNTRY_THE = /^(united|netherlands|philippines|bahamas|maldives|solomon|marshall|cook|falkland|faroe|cayman|comoros|gambia|seychelles|british|us |u\.s\.|french southern|dominican republic|czech republic|republic of|democratic republic|central african|.* islands$)/i;

export async function dig(from: Point, w: World, hint?: string): Promise<Result> {
  const to = antipode(from);
  const onLand = inPolys(to, w.land);
  const { city, km: cityKm } = w.cities.nearest(to);
  const base = { from, to, fromName: w.cities.label(from, hint), water: !onLand, km: tunnelKm(from.lat), city, cityKm };
  if (!onLand) {
    const landKm = Math.min(edgeKm(to, w.land), edgeKm(to, w.islets));
    return { ...base, kind: landKm < 60 ? 'coast' : 'ocean', place: withThe(nameAt(to, w.marine)), landKm };
  }
  const country = nameAt(to, await w.countries());
  const named = COUNTRY_THE.test(country) ? `the ${country}` : country;
  const kind: Kind = country === 'Antarctica' ? 'antarctica' : cityKm < 20 ? 'city' : cityKm > 300 ? 'island' : 'land';
  return { ...base, kind, place: kind === 'city' ? `${city.name}, ${country}` : named, landKm: 0 };
}
