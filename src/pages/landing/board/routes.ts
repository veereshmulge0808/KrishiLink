import type { Place } from '../../../components/road/places';
import { measure, MeasuredLine, placeAt } from '../../../lib/routeLine';
import type { LatLng } from '../../../types';
import { EXAMPLE_TRIPS, Pads, TripStop } from './trips';

/** Drawing units per kilometre when the board shows them one to one */
export const UNIT = 13.5;
const [WEST, NORTH] = [77.5, 13.25];
const [KM_EAST, KM_NORTH] = [108.44, 110.57];
export type Point = [x: number, y: number];
export const project = ({ lat, lng }: LatLng): Point => [(lng - WEST) * KM_EAST * UNIT, (NORTH - lat) * KM_NORTH * UNIT];
/** Reads "lat,lng lat,lng …" */
export const places = (text: string): LatLng[] => text.split(' ').map((pair) => {
  const [lat, lng] = pair.split(',').map(Number);
  return { lat, lng };
});

export const share = (value: number) => Math.max(0, Math.min(1, value));
export const smooth = (value: number) => share(value) ** 2 * (3 - 2 * share(value));

/** An example trip, ready for the board */
export interface Route {
  from: Place;
  stops: TripStop[];
  frame: Record<'wide' | 'narrow', { farms: Pads; city: Pads }>;
  line: MeasuredLine;
  road: Point[];
  /** Length of the drawn road */
  length: number;
  /** For each stop: how far along the road, and where */
  km: number[];
  at: Point[];
}

export const ROUTES: Route[] = EXAMPLE_TRIPS.map(({ road: text, ...trip }) => {
  const points = places(text);
  const line = measure(points);
  const road = points.map(project);
  return {
    ...trip,
    line,
    road,
    length: road.reduce((sum, [x, y], i) => (i ? sum + Math.hypot(x - road[i - 1][0], y - road[i - 1][1]) : 0), 0),
    km: trip.stops.map(({ at }) => line.at[at]),
    at: trip.stops.map(({ at }) => road[at]),
  };
});
/** Every trip has two farms and three kitchens: hub, farm, farm, hub, kitchen, kitchen, kitchen */
export const HUB = 3;
export const LAST = 6;
export const spot = ({ line }: Route, km: number) => project(placeAt(line, km));
