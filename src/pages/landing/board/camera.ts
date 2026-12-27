import { HUB, Point, Route, ROUTES, share, smooth, spot } from './routes';
import type { Pads } from './trips';

export interface Board {
  w: number; h: number;
  /** Size of the lorry, the houses and the letters */
  size: number;
  kind: 'wide' | 'narrow';
  /** Room around the four roads, and around the road of one trip */
  all: Pads; road: Pads;
  /** How large the country is shown on the highway, and from which size on the stops are close */
  highway: [least: number, most: number];
  close: number;
}
export const WIDE: Board = { w: 1000, h: 500, size: 1, kind: 'wide', all: [60, 60, 52, 48], road: [90, 120, 60, 84], highway: [0.8, 0.95], close: 2.1 };
export const NARROW: Board = { w: 560, h: 460, size: 1.25, kind: 'narrow', all: [138, 118, 50, 50], road: [60, 132, 70, 60], highway: [0.55, 0.62], close: 1.5 };

/** The middle of the picture, and how large it is shown (as a logarithm, so that zooming feels even) */
export interface View { x: number; y: number; zoom: number }

const edges = (points: Point[]) => {
  const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
  return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
};
function fit({ w, h }: Board, points: Point[], [left, right, top, bottom]: Pads): View {
  const [x1, x2, y1, y2] = edges(points);
  const zoom = Math.min(4.2, (w - left - right) / Math.max(1, x2 - x1), (h - top - bottom) / Math.max(1, y2 - y1));
  return { x: (x1 + x2) / 2 - (left - right) / 2 / zoom, y: (y1 + y2) / 2 - (top - bottom) / 2 / zoom, zoom: Math.log(zoom) };
}
const mix = (a: View, b: View, t: number): View => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, zoom: a.zoom + (b.zoom - a.zoom) * t });

const farmsOf = ({ at }: Route) => at.slice(0, HUB + 1);
const kitchensOf = ({ at }: Route) => at.slice(HUB + 1);
/** Views that never change are kept: the camera asks for them in every frame */
const kept = new Map<string, View>();
const keep = (board: Board, name: string, make: () => View) => {
  const key = `${board.kind} ${name}`;
  if (!kept.has(key)) kept.set(key, make());
  return kept.get(key)!;
};
export const farmView = (board: Board, route: Route) => keep(board, `${route.from} farms`, () => fit(board, farmsOf(route), route.frame[board.kind].farms));
export const cityView = (board: Board, route: Route) => keep(board, `${route.from} city`, () => fit(board, kitchensOf(route), route.frame[board.kind].city));
/** All four roads into the city */
export const allView = (board: Board) => keep(board, 'all', () => fit(board, ROUTES.flatMap(({ road }) => road), board.all));

/** On the highway. A road too long for the board is followed instead, and the board stops at its ends. */
export function highwayView(board: Board, route: Route, km: number): View {
  const whole = keep(board, `${route.from} road`, () => fit(board, route.road, board.road));
  const zoom = Math.max(board.highway[0], Math.min(board.highway[1], Math.exp(whole.zoom)));
  const [x1, x2, y1, y2] = edges(route.road);
  const here = spot(route, km);
  const [left, right, top, bottom] = board.road;
  const along = (place: number, from: number, to: number, size: number, before: number, after: number) => {
    const [least, most] = [from + (size / 2 - before) / zoom, to - (size / 2 - after) / zoom];
    return least > most ? (least + most) / 2 : Math.max(least, Math.min(most, place));
  };
  return { x: along(here[0], x1, x2, board.w, left, right), y: along(here[1], y1, y2, board.h, top, bottom), zoom: Math.log(zoom) };
}

/** Close to the farms, back for the highway, and close again in the city. The lorry always stays in the picture. */
export function viewAt(board: Board, route: Route, km: number): View {
  const { km: stops } = route;
  if (km <= stops[HUB]) return farmView(board, route);
  if (km >= stops[HUB + 1]) return cityView(board, route);
  const way = (km - stops[HUB]) / (stops[HUB + 1] - stops[HUB]);
  const road = highwayView(board, route, km);
  if (way < 0.5) return way < 0.28 ? mix(fit(board, [...farmsOf(route), spot(route, km)], route.frame[board.kind].farms), road, smooth(way / 0.28)) : road;
  return way > 0.66 ? mix(road, fit(board, [...kitchensOf(route), spot(route, km)], route.frame[board.kind].city), smooth((way - 0.66) / 0.3)) : road;
}

const between = (zoom: number, from: number, to: number) => share((zoom - Math.log(from)) / (Math.log(to) - Math.log(from)));
/** 0 on the highway, 1 close to the stops */
export const closeness = (board: Board, zoom: number) => between(zoom, board.highway[1], board.close);
/** 0 when all four roads are seen, 1 on the highway */
export const nearness = (board: Board, zoom: number) => between(zoom, Math.exp(allView(board).zoom), board.highway[0]);
