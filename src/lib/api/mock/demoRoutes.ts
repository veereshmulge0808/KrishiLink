import type { OptimizeRouteResponse, OptimizedStop, RoutePlanRequest } from '../../../features/pricing/hooks';
import { calculateDistanceKm } from '../../geo';

const SPEED_KMH = 25;
const STOP_MINUTES = 10;

const minutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));
const clock = (total: number) =>
  `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(Math.round(total) % 60).padStart(2, '0')}`;

/** Demo only: always drives to the nearest remaining stop, in straight lines. The live app uses the route service. */
export function planDemoRoutes({ hub, stops, vehicles, departure_time = '06:00', route_kind = 'delivery' }: RoutePlanRequest): OptimizeRouteResponse {
  const km = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) =>
    calculateDistanceKm({ lat: a.lat, lng: a.lon }, { lat: b.lat, lng: b.lon });
  let waiting = [...stops];

  const routes = vehicles.flatMap((vehicle) => {
    const planned: OptimizedStop[] = [];
    let here: { lat: number; lon: number } = hub;
    let time = minutes(departure_time);
    let load = 0;
    let distance = 0;
    for (;;) {
      const next = waiting
        .filter((stop) => load + stop.demand_kg <= vehicle.capacity_kg)
        .sort((a, b) => km(here, a) - km(here, b))[0];
      if (!next) break;
      const leg = km(here, next);
      distance += leg;
      time = Math.max(time + (leg / SPEED_KMH) * 60, minutes(next.window_start));
      planned.push({
        sequence: planned.length + 1, stop_id: next.id, name: next.name, lat: next.lat, lon: next.lon,
        demand_kg: next.demand_kg, eta: clock(time), window: `${next.window_start}–${next.window_end}`,
      });
      time += STOP_MINUTES;
      load += next.demand_kg;
      here = next;
      waiting = waiting.filter((stop) => stop !== next);
    }
    if (planned.length === 0) return [];
    distance += km(here, hub);
    time += (km(here, hub) / SPEED_KMH) * 60;
    return [{
      vehicle_id: vehicle.id, capacity_kg: vehicle.capacity_kg, total_load_kg: load,
      utilization_pct: Math.round((load / vehicle.capacity_kg) * 100),
      planned_km: Math.round(distance * 10) / 10, planned_minutes: Math.round(time - minutes(departure_time)),
      departure_time, return_time: clock(time), stops: planned,
      geometry: [hub, ...planned, hub].map(({ lat, lon }) => [lon, lat] as [number, number]),
    }];
  });

  return {
    status: waiting.length ? 'partial' : 'optimal', route_kind, hub_id: hub.id, osrm_source: 'demo', eta_method: 'demo',
    use_p90_buffer: false, vehicles_used: routes.length, unassigned_stops: waiting.map(({ id }) => id), no_road_stops: [], routes,
  };
}
