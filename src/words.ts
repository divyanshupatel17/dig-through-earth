import type { Result } from './geo';
export const num = (n: number) => Math.round(n).toLocaleString('en-US');
/** Rounded so a 1:50m map never pretends to be exact. */
export const about = (km: number) => (km < 10 ? 'under 10' : num(km < 100 ? Math.round(km / 5) * 5 : Math.round(km / 10) * 10));

// Jokes may exaggerate feelings, never facts. Numbers come only from the result.
const ROASTS: Record<Result['kind'], ((r: Result) => string)[]> = {
  ocean: [
    (r) => `The nearest land is ${about(r.landKm)} km away. Hope you packed a snorkel.`,
    () => 'You drilled through a whole planet and forgot a boat.',
    () => 'All that digging, and you still need swimming lessons.',
    (r) => `The closest city is ${r.city.name}. At ${about(r.cityKm)} km, nobody there heard the splash.`,
    () => 'Great news: ocean view. Bad news: only ocean view.',
    () => 'Google Maps would like to suggest literally any other route.',
  ],
  coast: [
    (r) => `Land was ${about(r.landKm)} km away. So close. So wet.`,
    () => 'You missed the beach. With a planet-sized drill.',
    () => 'Close enough to see land, too wet to brag about it.',
  ],
  island: [
    (r) => `Dry land! The nearest city is only ${about(r.cityKm)} km away. Start walking.`,
    () => 'You found land. The land did not find you any neighbours.',
    () => 'Solid ground, zero plans, no return ticket.',
  ],
  land: [
    () => 'Dry land! Most people who try this need a towel.',
    () => 'You hit land. Somewhere, a very confused farmer is calling someone.',
    (r) => `${r.city.name} is ${about(r.cityKm)} km away. Wipe off the magma before you say hi.`,
    () => 'Cheaper than a flight, and no middle seat.',
  ],
  city: [
    (r) => `Straight into ${r.city.name}. Please fill in the hole behind you.`,
    () => 'City to city through the core. Airlines hate this.',
    (r) => `You just opened the world's worst metro line, final stop ${r.city.name}.`,
  ],
  antarctica: [
    () => 'From molten core to solid ice. Your jacket is on the other side.',
    () => 'You dug through the hottest part of the planet to reach the coldest.',
    () => 'Congratulations on your new neighbours. They waddle.',
  ],
};
export function roast(r: Result, turn = 0) { const set = ROASTS[r.kind], seed = Math.abs(Math.round(r.from.lat * 10) * 31 + Math.round(r.from.lon * 10)); return set[(seed + turn) % set.length](r); }

export const where = (r: Result) => (r.water ? 'in' : r.kind === 'antarctica' ? 'in' : /islands?$/i.test(r.place) ? 'on' : 'in');
export const headline = (r: Result) => `I dug from ${r.fromName.replace(/^near /, 'near ')} and came out ${where(r)} ${r.place} ${r.water ? '💀' : r.kind === 'antarctica' ? '🥶' : '🤯'}`;
export const facts = (r: Result) => (r.water ? `${about(r.landKm)} km from the nearest land` : `${about(r.cityKm)} km from ${r.city.name}${r.place.endsWith(r.city.country) ? '' : `, ${r.city.country}`}`);
