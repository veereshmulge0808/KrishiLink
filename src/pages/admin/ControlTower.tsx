import React, { useEffect, useState } from 'react';
import { useAdminTrips } from '../../features/trips/hooks';
import { useHubs } from '../../features/hubs/hooks';
import {
  useAlerts,
  runRouteOptimization,
  type OptimizeRouteResponse,
  type OptimizedRoute,
} from '../../features/pricing/hooks';
import { useRouteSimulation } from '../../hooks/useRouteSimulation';
import { KpiCard } from '../../components/admin/KpiCard';
import { LiveMap } from '../../components/map/LiveMap';
import { AlertsFeed } from '../../components/admin/AlertsFeed';
import { ShoppingCart, Leaf, Clock, TrendingDown, Truck, AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export const ControlTower: React.FC = () => {
  const { t } = useTranslation();
  const { data: trips = [] } = useAdminTrips();
  const { data: hubs = [] } = useHubs();
  const { data: alerts = [] } = useAlerts();

  const [routePlans, setRoutePlans] = useState<OptimizeRouteResponse[]>([]);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);
  const [simPlaying, setSimPlaying] = useState(true);
  const [simSpeed, setSimSpeed] = useState<number>(5);

  useEffect(() => {
    let cancelled = false;
    Promise.allSettled([
      // Tier 1: First-Mile Farm Collection (Kolar Farms -> Kolar Village Hub)
      runRouteOptimization({
        hub: {
          id: 'h_kolar',
          name: 'Kolar Village Mini Hub',
          lat: 13.136,
          lon: 78.129,
        },
        stops: [
          {
            id: 'farm_vemgal',
            name: 'Vemgal Farm (Ramesh)',
            lat: 13.1672,
            lon: 78.0821,
            demand_kg: 320,
            window_start: '04:30',
            window_end: '06:30',
          },
          {
            id: 'farm_narasapura',
            name: 'Narasapura Farm (Narayanappa)',
            lat: 13.1395,
            lon: 78.0052,
            demand_kg: 280,
            window_start: '04:30',
            window_end: '06:30',
          },
          {
            id: 'farm_sugatur',
            name: 'Sugatur Farm (Muniyappa)',
            lat: 13.1755,
            lon: 78.1512,
            demand_kg: 240,
            window_start: '04:30',
            window_end: '06:30',
          },
        ],
        vehicles: [{ id: 'KA-07-FM-101', capacity_kg: 1000 }],
        route_kind: 'pickup',
        departure_time: '04:30',
        zone_id: 'kolar_corridor',
        day_of_week: 2,
        rainfall_mm: 2,
        use_p90_buffer: true,
      }),
      // Tier 2: Last-Mile City Delivery (Yeshwanthpur Main Hub -> Bengaluru Buyers)
      runRouteOptimization({
        hub: {
          id: 'hub_blr_main',
          name: 'Yeshwanthpur Main Hub',
          lat: 13.0285,
          lon: 77.5409,
        },
        stops: [
          {
            id: 'buyer_1',
            name: 'Indiranagar Hotel',
            lat: 12.9784,
            lon: 77.6408,
            demand_kg: 420,
            window_start: '07:00',
            window_end: '09:00',
          },
          {
            id: 'buyer_2',
            name: 'Koramangala Canteen',
            lat: 12.9352,
            lon: 77.6245,
            demand_kg: 380,
            window_start: '07:00',
            window_end: '09:00',
          },
          {
            id: 'buyer_3',
            name: 'Whitefield Kitchen',
            lat: 12.9698,
            lon: 77.75,
            demand_kg: 510,
            window_start: '07:00',
            window_end: '09:00',
          },
          {
            id: 'buyer_4',
            name: 'Jayanagar Wholesale',
            lat: 12.925,
            lon: 77.5938,
            demand_kg: 340,
            window_start: '07:00',
            window_end: '09:00',
          },
        ],
        vehicles: [
          { id: 'KA-01-LM-201', capacity_kg: 1000 },
          { id: 'KA-01-LM-202', capacity_kg: 1000 },
        ],
        route_kind: 'delivery',
        departure_time: '06:30',
        zone_id: 'bengaluru_central',
        day_of_week: 2,
        rainfall_mm: 5,
        use_p90_buffer: true,
      }),
    ]).then((results) => {
      if (cancelled) return;
      const fulfilled = results
        .filter((r): r is PromiseFulfilledResult<OptimizeRouteResponse> => r.status === 'fulfilled')
        .map((r) => r.value);
      setRoutePlans(fulfilled);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const allOptimizedRoutes: OptimizedRoute[] = React.useMemo(
    () => routePlans.flatMap((p) => p.routes || []),
    [routePlans]
  );

  const { vehicles: simulatedVehicles, resetSimulation } = useRouteSimulation(
    allOptimizedRoutes,
    { baseSpeedKmh: 28, speedMultiplier: simSpeed, isPlaying: simPlaying }
  );

  const activeVehicles = trips
    .filter((t) => t.status === 'STARTED' && t.current_location)
    .map((t) => ({
      id: t.vehicle_id,
      name: t.driver?.name,
      location: t.current_location!,
      speed_kmh: t.current_location?.speed_kmh,
      eta_minutes: t.eta_minutes,
      trip_id: t.id,
    }));

  const liveFleetCount = Math.max(
    trips.filter((t) => t.status === 'STARTED').length,
    allOptimizedRoutes.length
  );
  const osrmSourceLabel = routePlans[0]?.osrm_source || 'osrm_public';

  return (
    <div className="space-y-6">
      {/* Page Title */}
      <div>
        <h2 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">
          {t('admin.controlTower')}
        </h2>
        <p className="text-xs text-slate-500 mt-1">
          Realtime Karnataka Farm-to-City Agri Supply Chain Monitoring
        </p>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <KpiCard
          title={t('admin.kpiOrdersToday')}
          value="48"
          subtitle="₹2.84L Gross"
          icon={<ShoppingCart className="h-4 w-4 text-emerald-600" />}
          trend={{ value: '+14%', isPositive: true }}
        />
        <KpiCard
          title={t('admin.kpiKgCollected')}
          value="3,720 kg"
          subtitle="9 Hubs aggregate"
          icon={<Leaf className="h-4 w-4 text-emerald-600" />}
          trend={{ value: '+8%', isPositive: true }}
        />
        <KpiCard
          title={t('admin.kpiOnTime')}
          value="96.2%"
          subtitle="Target ≥ 95%"
          icon={<Clock className="h-4 w-4 text-blue-600" />}
          trend={{ value: '+1.2%', isPositive: true }}
        />
        <KpiCard
          title={t('admin.kpiWastage')}
          value="1.4%"
          subtitle="Tolerance 2.0%"
          icon={<TrendingDown className="h-4 w-4 text-purple-600" />}
          trend={{ value: '-0.3%', isPositive: true }}
        />
        <KpiCard
          title={t('admin.kpiActiveTrips')}
          value={liveFleetCount}
          subtitle={allOptimizedRoutes.length ? `OR-Tools + ${osrmSourceLabel}` : '4 Assigned Fleet'}
          icon={<Truck className="h-4 w-4 text-indigo-600" />}
        />
        <KpiCard
          title={t('admin.kpiAlerts')}
          value={alerts.length}
          subtitle="Requires attention"
          icon={<AlertTriangle className="h-4 w-4 text-amber-500" />}
          trend={{ value: 'Active', isPositive: false }}
        />
      </div>

      {/* Main Grid: Large Fleet Map + Alerts Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Large Map View */}
        <div className="lg:col-span-2 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
              {t('admin.liveFleetMap')}
            </h3>
            <div className="flex items-center gap-1.5 text-xs">
              {allOptimizedRoutes.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => setSimPlaying((p) => !p)}
                    className="px-2.5 py-1 rounded-lg font-semibold bg-blue-600 text-white hover:bg-blue-700"
                  >
                    {simPlaying ? '⏸ Pause' : '▶ Play'}
                  </button>
                  <button
                    type="button"
                    onClick={resetSimulation}
                    className="px-2 py-1 rounded-lg font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                    title="Restart fleet simulation"
                  >
                    ↺
                  </button>
                  {selectedVehicleId && (
                    <button
                      type="button"
                      onClick={() => setSelectedVehicleId(null)}
                      className="px-2 py-1 rounded-lg font-semibold bg-blue-50 text-blue-700 border border-blue-200"
                    >
                      All Fleet
                    </button>
                  )}
                  {[1, 5, 15].map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => setSimSpeed(spd)}
                      className={`px-2 py-1 rounded-lg font-semibold border ${
                        simSpeed === spd
                          ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900'
                          : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </>
              )}
              <span className="text-slate-400 ml-1">Live OSRM + OR-Tools</span>
            </div>
          </div>

          <div className="rounded-3xl overflow-hidden shadow-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <LiveMap
              zoom={10}
              vehicles={activeVehicles}
              hubs={hubs}
              stops={trips.flatMap((t) => t.stops)}
              optimizedRoutes={allOptimizedRoutes}
              simulatedVehicles={simulatedVehicles}
              selectedVehicleId={selectedVehicleId}
              routePolyline={trips.find((t) => t.status === 'STARTED')?.route_polyline ?? []}
              showLayerControls={true}
              className="h-[480px] w-full"
            />
          </div>

          {allOptimizedRoutes.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {allOptimizedRoutes.map((rt) => {
                const sim = simulatedVehicles.find((v) => v.vehicle_id === rt.vehicle_id);
                const isSelected = selectedVehicleId === rt.vehicle_id;
                const isFirstMile = rt.vehicle_id.includes('-FM-');
                return (
                  <button
                    key={rt.vehicle_id}
                    type="button"
                    onClick={() =>
                      setSelectedVehicleId((prev) =>
                        prev === rt.vehicle_id ? null : rt.vehicle_id
                      )
                    }
                    className={`text-left p-3 rounded-2xl border transition shadow-sm ${
                      isSelected
                        ? 'border-blue-600 bg-blue-50/40 dark:bg-blue-950/30 ring-2 ring-blue-500/30'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="text-slate-900 dark:text-white">🚚 {rt.vehicle_id}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] ${
                          isFirstMile
                            ? 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                            : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                        }`}
                      >
                        {isFirstMile ? 'First Mile' : 'Last Mile'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      {rt.total_load_kg}/{rt.capacity_kg} kg ({rt.utilization_pct}%) • {rt.planned_km} km
                    </p>
                    {sim && (
                      <p className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 mt-1 truncate">
                        {sim.is_finished
                          ? '✅ Returned to hub'
                          : sim.dwelling_stop_id
                          ? `⏳ ${sim.next_stop_name}`
                          : `▶ ${sim.speed_kmh} km/h → ${sim.next_stop_name}`}
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Operational Alerts Feed */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
              {t('admin.alertsFeed')} ({alerts.length})
            </h3>
            <span className="text-xs text-emerald-600 font-bold">Auto-Sync</span>
          </div>

          <AlertsFeed alerts={alerts} />
        </div>
      </div>
    </div>
  );
};
