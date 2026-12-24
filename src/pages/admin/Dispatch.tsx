import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Route, Send } from 'lucide-react';
import { EmptyState } from '../../components/common/EmptyState';
import { ErrorState } from '../../components/common/ErrorState';
import { Notice } from '../../components/common/Notice';
import { TableSkeleton } from '../../components/common/Skeletons';
import { Field, inputClass } from '../../components/forms/Field';
import { LiveMap, ROUTE_COLORS } from '../../components/map/LiveMap';
import { Button } from '../../components/ui/button';
import { useHubs } from '../../features/hubs/hooks';
import { runRouteOptimization, useSettings, type OptimizedRoute, type OptimizeRouteResponse } from '../../features/pricing/hooks';
import { useAssignTrip } from '../../features/trips/hooks';
import { getAvailableDrivers, getDispatchPool } from '../../lib/api';
import { formatDate, parseTimestamp } from '../../lib/format';
import { slotLabel } from '../../lib/orderText';
import { LatLng, TripStop } from '../../types';

type TripKind = 'FIRST_MILE' | 'LAST_MILE';

interface Task {
  id: string;
  day: string;
  name: string;
  detail: string;
  kg: number;
  location: LatLng | null;
  hubId?: string | null;
  from: string; // earliest and latest arrival, HH:MM
  to: string;
}

const istClock = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' }).format(parseTimestamp(iso));
const addHours = (clock: string, hours: number) => {
  const hour = Number(clock.slice(0, 2)) + hours;
  return hour > 23 ? '23:59' : `${String(hour).padStart(2, '0')}${clock.slice(2)}`;
};
const DEPARTURE: Record<TripKind, string> = { FIRST_MILE: '04:30', LAST_MILE: '07:30' };
/** A lorry that reaches its last farm later than this is not back in time for the kitchens. */
const LAST_PICKUP = '07:15';

/** The area whose traffic pattern the travel-time model should use. */
function trafficZone({ lat, lng }: LatLng): string {
  if (lng > 77.85) return 'kolar_corridor';
  if (lat > 13.15) return 'chikkaballapur_corridor';
  return 'bengaluru_central';
}

export const Dispatch: React.FC = () => {
  const poolQuery = useQuery({ queryKey: ['dispatch_pool'], queryFn: getDispatchPool, refetchInterval: 30_000 });
  const minLoadKg = useSettings().data?.min_route_payload_kg ?? 0;
  const { data: drivers = [] } = useQuery({ queryKey: ['available_drivers'], queryFn: getAvailableDrivers, refetchInterval: 30_000 });
  const { data: hubs = [] } = useHubs();
  const assign = useAssignTrip();

  const [kind, setKind] = useState<TripKind>('FIRST_MILE');
  const [chosenDay, setChosenDay] = useState('');
  const [selected, setSelected] = useState<string[]>([]); // in the order they were chosen
  const [chosenHub, setChosenHub] = useState('');
  const [departure, setDeparture] = useState(DEPARTURE.FIRST_MILE);
  const [rainMm, setRainMm] = useState(0);
  const [plan, setPlan] = useState<OptimizeRouteResponse | null>(null);
  const [planning, setPlanning] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [manualDriver, setManualDriver] = useState('');

  const pool = poolQuery.data;
  const tasks = useMemo<Task[]>(() => {
    if (!pool) return [];
    if (kind === 'FIRST_MILE') {
      return pool.farmer_pickups.map((listing) => {
        const from = listing.ready_by_iso ? istClock(listing.ready_by_iso) : DEPARTURE.FIRST_MILE;
        return {
          id: listing.id, day: listing.listing_date, name: listing.farmer_name ?? 'Farmer', kg: listing.est_kg,
          detail: [listing.crop?.name_en ?? listing.crop_name, listing.village, listing.ready_by && `ready ${listing.ready_by}`].filter(Boolean).join(' · '),
          location: listing.location ?? null, hubId: listing.nearest_hub_id, from, to: from < '06:30' ? LAST_PICKUP : addHours(from, 1),
        };
      });
    }
    return pool.buyer_deliveries.map((order) => {
      const [from = '08:30', to = '11:30'] = order.slot.split('-');
      return {
        id: order.id, day: order.delivery_date, name: order.buyer_name ?? 'Buyer', from, to,
        kg: order.items.reduce((sum, item) => sum + (item.confirmed_kg ?? item.qty_kg), 0),
        detail: [slotLabel(order.slot), order.address].filter(Boolean).join(' · '),
        location: order.location, hubId: order.delivery_hub_id,
      };
    });
  }, [pool, kind]);

  const days = [...new Set(tasks.map((task) => task.day))].sort();
  const day = days.includes(chosenDay) ? chosenDay : days[0] ?? '';
  const visible = tasks.filter((task) => task.day === day);
  const chosen = selected.flatMap((id) => visible.find((task) => task.id === id) ?? []);
  const totalKg = Math.round(chosen.reduce((sum, task) => sum + task.kg, 0) * 10) / 10;
  const hubId = chosenHub || chosen.find((task) => task.hubId)?.hubId || hubs[0]?.id || '';
  const hub = hubs.find((item) => item.id === hubId);

  const stopNames = (ids: string[]) => ids.map((id) => tasks.find((task) => task.id === id)?.name ?? id).join(', ');
  const noRoad = plan?.no_road_stops ?? [];
  const noRoom = plan?.unassigned_stops.filter((id) => !noRoad.includes(id)) ?? [];

  const reset = () => { setPlan(null); setError(''); setDone(''); };
  const switchKind = (next: TripKind) => {
    reset();
    setKind(next);
    setSelected([]);
    setChosenHub('');
    setDeparture(DEPARTURE[next]);
  };
  const toggle = (id: string) => {
    reset();
    setSelected((ids) => (ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id]));
  };

  const planRoutes = async () => {
    if (!hub) return;
    reset();
    setPlanning(true);
    try {
      setPlan(await runRouteOptimization({
        hub: { id: hub.id, name: hub.name, lat: hub.location.lat, lon: hub.location.lng },
        stops: chosen.map((task) => ({
          id: task.id, name: task.name, lat: task.location!.lat, lon: task.location!.lng,
          demand_kg: Math.ceil(task.kg), window_start: task.from, window_end: task.to,
        })),
        vehicles: drivers.flatMap(({ vehicle }) => (vehicle ? [{ id: vehicle.id, capacity_kg: vehicle.capacity_kg }] : [])),
        route_kind: kind === 'FIRST_MILE' ? 'pickup' : 'delivery',
        departure_time: departure,
        zone_id: trafficZone(hub.location),
        day_of_week: (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7, // Monday is 0
        rainfall_mm: rainMm,
        use_p90_buffer: true,
      }));
    } catch (problem) {
      setError(`${problem instanceof Error ? problem.message : 'Route planning failed'}. You can still assign the stops yourself below.`);
    } finally {
      setPlanning(false);
    }
  };

  const assignStops = (driverId: string, ids: string[], route?: OptimizedRoute) => {
    const driver = drivers.find((item) => item.user_id === driverId);
    if (!driver?.vehicle) return;
    const at = (clock: string) => `${day}T${clock}:00+05:30`;
    const stops = ids.map((id, index) => {
      const task = tasks.find((item) => item.id === id)!;
      const eta = route?.stops[index]?.eta;
      return {
        id: `stop_${id}`, trip_id: '', seq: index + 1, status: 'PLANNED', location: task.location, name: task.name,
        address: task.detail, expected_kg: task.kg, eta: eta ?? '', eta_at: eta && at(eta),
        ...(kind === 'FIRST_MILE' ? { type: 'PICKUP', listing_id: id } : { type: 'DELIVERY', order_id: id }),
      } as TripStop & { eta_at?: string };
    });
    setDone('');
    assign.mutate(
      {
        driver_id: driverId, vehicle_id: driver.vehicle.id, hub_id: hubId, type: kind, stops,
        planned_start: at(route?.departure_time ?? departure), planned_km: route?.planned_km, planned_minutes: route?.planned_minutes,
      },
      {
        onSuccess: () => {
          setDone(`Trip with ${ids.length} ${ids.length === 1 ? 'stop' : 'stops'} given to ${driver.name}.`);
          setSelected((all) => all.filter((id) => !ids.includes(id)));
          setPlan((current) => current && { ...current, routes: current.routes.filter((item) => item !== route) });
          setManualDriver('');
        },
      },
    );
  };

  if (poolQuery.isLoading) return <TableSkeleton rows={6} />;
  if (!pool) return <ErrorState title="Could not load the work to plan" message={poolQuery.error?.message ?? ''} onRetry={() => poolQuery.refetch()} />;

  const card = 'rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-4';
  const manual = drivers.find((driver) => driver.user_id === manualDriver);
  const tooHeavy = !!manual?.vehicle && totalKg > manual.vehicle.capacity_kg;
  const tabs = [
    { id: 'FIRST_MILE' as const, label: 'Collect from farms', count: pool.farmer_pickups.length },
    { id: 'LAST_MILE' as const, label: 'Deliver to buyers', count: pool.buyer_deliveries.length },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-black">Plan routes</h2>
          <p className="text-sm text-slate-500 mt-1">Choose the stops, plan the routes, then give each route to a driver.</p>
        </div>
        <div className="flex p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800" role="tablist">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={kind === tab.id}
              onClick={() => switchKind(tab.id)}
              className={`px-4 min-h-[40px] rounded-lg text-sm font-bold ${kind === tab.id ? 'bg-white dark:bg-slate-900 shadow-sm' : 'text-slate-600 dark:text-slate-400'}`}
            >
              {tab.label} ({tab.count})
            </button>
          ))}
        </div>
      </div>

      {done && <Notice tone="success" onClose={() => setDone('')}>{done} <Link to="/admin/trips" className="underline">See trips</Link></Notice>}
      {(error || assign.error) && <Notice tone="error">{error || assign.error?.message}</Notice>}
      {kind === 'LAST_MILE' && pool.unallocated_orders > 0 && (
        <Notice tone="warning">
          {pool.unallocated_orders} {pool.unallocated_orders === 1 ? 'order still needs' : 'orders still need'} payment and confirmed weights.{' '}
          <Link to="/admin/orders" className="underline">Open orders</Link>
        </Notice>
      )}

      <div className="grid gap-5 lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[300px_minmax(0,1fr)_320px] 2xl:grid-cols-[360px_minmax(0,1fr)_380px] items-start">
        <section className={`${card} space-y-3`}>
          <div className="flex items-end justify-between gap-3">
            <Field label="Day" className="flex-1">
              <select value={day} onChange={(event) => { reset(); setSelected([]); setChosenDay(event.target.value); }} className={inputClass} disabled={days.length === 0}>
                {days.length === 0 && <option value="">No work waiting</option>}
                {days.map((value) => <option key={value} value={value}>{formatDate(value)}</option>)}
              </select>
            </Field>
            <Button
              variant="outline"
              disabled={!visible.some((task) => task.location)}
              onClick={() => { reset(); setSelected(chosen.length ? [] : visible.filter((task) => task.location).map((task) => task.id)); }}
            >
              {chosen.length ? 'Clear' : 'Select all'}
            </Button>
          </div>
          {visible.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              {kind === 'FIRST_MILE' ? 'No harvests are waiting for collection.' : 'No confirmed orders are waiting for delivery.'}
            </p>
          ) : (
            <ul className="space-y-2 max-h-[60vh] overflow-y-auto">
              {visible.map((task) => (
                <li key={task.id}>
                  <label className={`flex items-start gap-3 p-3 rounded-xl border ${
                    selected.includes(task.id) ? 'border-primary bg-emerald-50/60 dark:bg-emerald-950/30' : 'border-slate-200 dark:border-slate-700'
                  } ${task.location ? 'cursor-pointer' : 'opacity-70'}`}>
                    <input type="checkbox" disabled={!task.location} checked={selected.includes(task.id)} onChange={() => toggle(task.id)} className="mt-1 h-4 w-4 accent-primary" />
                    <span className="min-w-0 flex-1 text-sm">
                      <span className="flex justify-between gap-2 font-bold"><span className="truncate">{task.name}</span><span className="shrink-0">{task.kg} kg</span></span>
                      <span className="block text-slate-500 line-clamp-2">{task.detail}</span>
                      {!task.location && <span className="block text-amber-700 dark:text-amber-400 font-semibold">Location missing. Add it on the {kind === 'FIRST_MILE' ? 'farmer' : 'buyer'} first.</span>}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          {kind === 'FIRST_MILE' && pool.ineligible_pickups.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer font-semibold text-slate-600 dark:text-slate-300">
                {pool.ineligible_pickups.length} below the farmer's minimum weight
              </summary>
              <ul className="mt-2 space-y-1 text-slate-500">
                {pool.ineligible_pickups.map((listing) => (
                  <li key={listing.id}>{listing.farmer_name}: {listing.est_kg} kg {listing.crop?.name_en} (minimum {listing.min_kg_applied} kg)</li>
                ))}
              </ul>
            </details>
          )}
        </section>

        <section className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800">
          <LiveMap
            hubs={hub ? [hub] : []}
            stops={plan?.routes.length ? [] : visible.flatMap((task) => (task.location
              ? [{ id: task.id, type: kind === 'FIRST_MILE' ? 'PICKUP' as const : 'DELIVERY' as const, name: task.name, location: task.location, expected_kg: task.kg, seq: selected.indexOf(task.id) + 1 || undefined }]
              : []))}
            optimizedRoutes={plan?.routes ?? []}
            className="h-[420px] lg:h-[calc(100vh-240px)] lg:min-h-[480px] w-full"
          />
        </section>

        <section className="space-y-4 lg:col-span-2 xl:col-span-1">
          <div className={`${card} space-y-3`}>
            <p className="font-black">{chosen.length} {chosen.length === 1 ? 'stop' : 'stops'} · {totalKg} kg</p>
            <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-2">
              <Field label={kind === 'FIRST_MILE' ? 'Bring to hub' : 'Load at hub'} className="xl:col-span-2">
                <select value={hubId} onChange={(event) => { reset(); setChosenHub(event.target.value); }} className={inputClass}>
                  {hubs.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </Field>
              <Field label="Leave after"><input type="time" value={departure} onChange={(event) => { reset(); setDeparture(event.target.value); }} className={inputClass} /></Field>
              <Field label="Rain expected (mm)"><input type="number" min={0} max={300} value={rainMm} onChange={(event) => { reset(); setRainMm(Math.max(0, Number(event.target.value))); }} className={inputClass} /></Field>
            </div>
            <Button onClick={planRoutes} disabled={planning || chosen.length === 0 || drivers.length === 0 || !hub || !departure} size="lg" className="w-full">
              <Route className="h-5 w-5 mr-2" />
              {planning ? 'Planning…' : `Plan routes for ${drivers.length} ${drivers.length === 1 ? 'vehicle' : 'vehicles'}`}
            </Button>
            {drivers.length === 0 && (
              <p className="text-sm text-amber-700 dark:text-amber-400">
                No driver is free. A driver must be on duty, have a vehicle and have no unfinished trip. <Link to="/admin/drivers" className="underline">Open drivers</Link>
              </p>
            )}
          </div>

          {plan?.osrm_source === 'haversine_fallback' && (
            <Notice tone="warning">
              The road service did not answer. These distances and times are estimates and can be far off. Plan again in a few minutes, or check the route on a map before you send a driver.
            </Notice>
          )}
          {noRoad.length > 0 && (
            <Notice tone="error">
              No road found to: {stopNames(noRoad)}. Check the map location of the {kind === 'FIRST_MILE' ? 'farmer' : 'buyer'}.
            </Notice>
          )}
          {noRoom.length > 0 && (
            <Notice tone="warning">
              Not on any route: {stopNames(noRoom)}. The vehicles are full or cannot arrive in time.
            </Notice>
          )}
          {plan?.routes.map((route, index) => {
            const driver = drivers.find((item) => item.vehicle?.id === route.vehicle_id);
            return (
              <article key={route.vehicle_id} className={`${card} space-y-3`}>
                <div className="flex items-start gap-3">
                  <span className="mt-1 h-4 w-4 rounded-full shrink-0" style={{ backgroundColor: ROUTE_COLORS[index % ROUTE_COLORS.length] }} />
                  <div className="text-sm">
                    <p className="font-black text-base">{driver?.name ?? 'Driver'} · {driver?.vehicle?.reg_no}</p>
                    <p className="text-slate-500">{route.total_load_kg} of {route.capacity_kg} kg ({Math.round(route.utilization_pct)}% full) · {route.planned_km} km · {route.departure_time} to {route.return_time}</p>
                  </div>
                </div>
                {route.total_load_kg < minLoadKg && (
                  <Notice tone="warning">This load is below your smallest useful load of {minLoadKg} kg. Add a stop, or combine it with another day.</Notice>
                )}
                <ol className="text-sm space-y-1.5">
                  {route.stops.map((stop) => (
                    <li key={stop.stop_id} className="flex justify-between gap-3">
                      <span className="truncate">{stop.sequence}. {stop.name}</span>
                      <span className="shrink-0 font-semibold">{stop.eta} · {stop.demand_kg} kg</span>
                    </li>
                  ))}
                </ol>
                <Button disabled={!driver || assign.isPending} onClick={() => driver && assignStops(driver.user_id, route.stops.map((stop) => stop.stop_id), route)} className="w-full">
                  <Send className="h-4 w-4 mr-2" />
                  Give to {driver?.name ?? 'driver'}
                </Button>
              </article>
            );
          })}

          {chosen.length > 0 && drivers.length > 0 && !plan?.routes.length && (
            <details className={card} open={!!error}>
              <summary className="cursor-pointer font-bold text-sm">Assign without planning</summary>
              <div className="mt-3 space-y-3">
                <p className="text-sm text-slate-500">Stops keep the order in which you selected them.</p>
                <Field label="Driver">
                  <select value={manualDriver} onChange={(event) => setManualDriver(event.target.value)} className={inputClass}>
                    <option value="">Choose…</option>
                    {drivers.map((driver) => (
                      <option key={driver.user_id} value={driver.user_id}>{driver.name} · {driver.vehicle?.reg_no} ({driver.vehicle?.capacity_kg} kg)</option>
                    ))}
                  </select>
                </Field>
                {tooHeavy && <Notice tone="warning">{totalKg} kg is more than this vehicle can carry.</Notice>}
                <Button variant="outline" disabled={!manualDriver || tooHeavy || !hub || assign.isPending} onClick={() => assignStops(manualDriver, chosen.map((task) => task.id))} className="w-full">
                  Assign {chosen.length} {chosen.length === 1 ? 'stop' : 'stops'}
                </Button>
              </div>
            </details>
          )}
          {!chosen.length && !plan && visible.length > 0 && <EmptyState title="Select stops to begin" description="Tick the stops on the left, or press Select all." />}
        </section>
      </div>
    </div>
  );
};
