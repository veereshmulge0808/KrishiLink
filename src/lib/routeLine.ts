import type { LatLng } from '../types';

/** A road line prepared for quick questions: how far along it a place is, and what is at a distance. */
export interface MeasuredLine {
  points: LatLng[];
  /** Kilometres from the start to each point */
  at: number[];
  km: number;
}

const kmBetween = (a: LatLng, b: LatLng) =>
  Math.hypot((b.lng - a.lng) * 111.32 * Math.cos((a.lat * Math.PI) / 180), (b.lat - a.lat) * 110.57);

export function measure(points: LatLng[]): MeasuredLine {
  const at = [0];
  for (let i = 1; i < points.length; i += 1) at.push(at[i - 1] + kmBetween(points[i - 1], points[i]));
  return { points, at, km: at[at.length - 1] ?? 0 };
}

/** The nearest place on the line: how far along it is, and how far away the given place lies. */
export function locate(line: MeasuredLine, place: LatLng, from = 0): { along: number; away: number } {
  const east = 111.32 * Math.cos((place.lat * Math.PI) / 180);
  let best = { along: 0, away: Infinity };
  for (let i = 1; i < line.points.length; i += 1) {
    if (line.at[i] < from) continue; // a round trip passes the same place twice; do not jump back
    const [a, b] = [line.points[i - 1], line.points[i]];
    const [x1, y1] = [(a.lng - place.lng) * east, (a.lat - place.lat) * 110.57];
    const [dx, dy] = [(b.lng - a.lng) * east, (b.lat - a.lat) * 110.57];
    const length = dx * dx + dy * dy;
    const share = length ? Math.max(0, Math.min(1, -(x1 * dx + y1 * dy) / length)) : 0;
    const away = Math.hypot(x1 + share * dx, y1 + share * dy);
    if (away < best.away - 0.001) best = { along: line.at[i - 1] + share * (line.at[i] - line.at[i - 1]), away };
  }
  return best;
}

const segment = (line: MeasuredLine, km: number) => {
  let [low, high] = [0, line.at.length - 1];
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (line.at[middle] <= km) low = middle;
    else high = middle;
  }
  return low;
};

/** The place on the line after so many kilometres, and the direction of the road there (0 is north). */
export function placeAt(line: MeasuredLine, km: number): LatLng & { heading: number } {
  const i = segment(line, km);
  const [a, b] = [line.points[i], line.points[i + 1] ?? line.points[i]];
  const length = (line.at[i + 1] ?? line.at[i]) - line.at[i];
  const share = length ? Math.max(0, Math.min(1, (km - line.at[i]) / length)) : 0;
  return { lat: a.lat + (b.lat - a.lat) * share, lng: a.lng + (b.lng - a.lng) * share, heading: headingTo(a, b) };
}

export const headingTo = (a: LatLng, b: LatLng) =>
  ((Math.atan2((b.lng - a.lng) * Math.cos((a.lat * Math.PI) / 180), b.lat - a.lat) * 180) / Math.PI + 360) % 360;

/** The line cut in two at a distance: the road behind and the road ahead. */
export function cut(line: MeasuredLine, km: number): [behind: LatLng[], ahead: LatLng[]] {
  const i = segment(line, km);
  const here = placeAt(line, km);
  return [[...line.points.slice(0, i + 1), here], [here, ...line.points.slice(i + 1)]];
}
