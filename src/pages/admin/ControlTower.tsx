import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { AlertsFeed } from '../../components/admin/AlertsFeed';
import { Figures } from '../../components/admin/Figures';
import { ErrorState } from '../../components/common/ErrorState';
import { LiveMap } from '../../components/map/LiveMap';
import { TripStatusPill } from '../../components/trip/TripStatusPill';
import { useHubs } from '../../features/hubs/hooks';
import { useAdminOverview, useAlerts } from '../../features/pricing/hooks';
import { useAdminTrips } from '../../features/trips/hooks';
import { formatPaiseToRupees } from '../../lib/format';
import { useChannel } from '../../lib/realtime/useChannel';
import { LatLng } from '../../types';

const ACTIVE = ['ASSIGNED', 'ACKNOWLEDGED', 'STARTED', 'AT_HUB', 'INCIDENT'];
const KINDS: Record<string, string> = { FIRST_MILE: 'Collection', LAST_MILE: 'Delivery', TRANSFER: 'Hub transfer', MIDDLE_MILE: 'Hub transfer' };

export const ControlTower: React.FC = () => {
  const { t } = useTranslation();
  const overview = useAdminOverview();
  const { data: trips = [] } = useAdminTrips();
  const { data: hubs = [] } = useHubs();
  const { data: alerts = [] } = useAlerts();
  const [demoPositions, setDemoPositions] = useState<Record<string, LatLng>>({});

  const active = trips.filter((trip) => ACTIVE.includes(trip.status));
  const moving = active.find((trip) => trip.status === 'STARTED');
  useChannel(moving ? `trip:${moving.id}` : null, (msg) => {
    if (msg.event === 'location' && msg.data?.location) {
      setDemoPositions((all) => ({ ...all, [msg.data.trip_id ?? moving!.id]: msg.data.location }));
    }
  });

  const vehicles = active.flatMap((trip) => {
    const location = demoPositions[trip.id] ?? trip.current_location;
    return location ? [{ id: trip.id, name: `${trip.driver?.name ?? 'Driver'} · ${trip.vehicle?.reg_no ?? ''}`, location }] : [];
  });
  const stops = active.flatMap((trip) =>
    trip.stops.flatMap((stop) => (stop.location && stop.status !== 'COMPLETED' && stop.status !== 'SKIPPED' ? [{ ...stop, location: stop.location }] : [])));

  const data = overview.data;
  const loading = '…';
  const percent = (value: number | null | undefined, digits = 1) => (data ? (value == null ? '–' : `${value.toFixed(digits)}%`) : loading);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-black">{t('admin.controlTower')}</h2>
        <p className="text-sm text-slate-500 mt-1">Work in progress and anything that needs attention.</p>
      </div>

      {overview.error && !data ? (
        <ErrorState title="Could not load today's numbers" message={overview.error.message} onRetry={() => overview.refetch()} />
      ) : (
        <Figures
          items={[
            { label: 'Due today', value: data?.orders_today ?? loading, note: data && `${data.active_orders} open on all days` },
            { label: 'Value due today', value: data ? formatPaiseToRupees(data.order_value_today) : loading, note: 'Orders for delivery today' },
            { label: 'Collected today', value: data ? `${data.kg_collected_today.toLocaleString('en-IN')} kg` : loading, note: 'Weighed at farms' },
            { label: 'On time', value: percent(data?.on_time_pct), note: data?.deliveries_measured ? `${data.deliveries_measured} deliveries measured` : 'No deliveries measured yet' },
            { label: 'Rejected at hubs', value: percent(data?.wastage_pct), note: data?.wastage_pct == null ? 'No hub weigh-ins yet' : 'Share of weight at hubs' },
            { label: 'Active trips', value: data?.active_trips ?? loading, note: `${vehicles.length} sharing a position` },
          ]}
        />
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px] items-start">
        <div className="space-y-4 min-w-0">
          <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800">
            <LiveMap vehicles={vehicles} hubs={hubs} stops={stops} showLayerControls className="h-[380px] sm:h-[480px] w-full" />
          </div>
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <div className="p-4 flex justify-between items-center">
              <h3 className="font-black">Active trips</h3>
              <Link to="/admin/trips" className="text-sm font-bold text-primary">All trips</Link>
            </div>
            {active.length === 0 ? (
              <p className="px-4 pb-6 text-sm text-slate-500">No trips yet. <Link to="/admin/dispatch" className="font-bold text-primary">Plan routes</Link></p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {active.map((trip) => (
                  <li key={trip.id}>
                    <Link to={`/admin/trips/${trip.id}`} className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm hover:bg-slate-50 dark:hover:bg-slate-800/60">
                      <span>
                        <span className="font-bold block">{trip.driver?.name ?? 'Driver'} · {trip.vehicle?.reg_no}</span>
                        <span className="text-slate-500">
                          {KINDS[trip.type] ?? trip.type}, {trip.stops.filter((stop) => stop.status === 'COMPLETED').length} of {trip.stops.length} stops done
                        </span>
                      </span>
                      <TripStatusPill status={trip.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <section className="space-y-3">
          <h3 className="font-black flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-500" />{t('admin.alertsFeed')} ({alerts.length})</h3>
          <AlertsFeed alerts={alerts} />
        </section>
      </div>
    </div>
  );
};
