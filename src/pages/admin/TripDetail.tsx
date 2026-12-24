import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { type Text, useSay } from '../../i18n/say';
import { CallButton } from '../../components/call/CallButton';
import { ErrorState } from '../../components/common/ErrorState';
import { Notice } from '../../components/common/Notice';
import { TableSkeleton } from '../../components/common/Skeletons';
import { TextField } from '../../components/forms/Field';
import { FormDialog } from '../../components/forms/FormDialog';
import { LiveMap } from '../../components/map/LiveMap';
import { TripStatusPill } from '../../components/trip/TripStatusPill';
import { TripTimeline } from '../../components/trip/TripTimeline';
import { Button } from '../../components/ui/button';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { useSettings } from '../../features/pricing/hooks';
import { useAdminTrip, useCancelTrip, useCloseTrip, useConfirmArrival, useReleaseRemainingStops } from '../../features/trips/hooks';
import { useTripRoad } from '../../features/tracking/hooks';
import { useChannel } from '../../lib/realtime/useChannel';
import { Trip, TripType } from '../../types';

const TITLES: Record<TripType, Text> = { FIRST_MILE: 'Farm collection', LAST_MILE: 'Buyer deliveries', TRANSFER: 'Hub transfer', MIDDLE_MILE: 'Hub transfer' };

export const TripDetail: React.FC = () => {
  const say = useSay();
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { data: trip, isLoading, error, refetch } = useAdminTrip(id);
  const { data: settings } = useSettings();
  const cancel = useCancelTrip();
  const close = useCloseTrip();
  const release = useReleaseRemainingStops();
  const arrive = useConfirmArrival();
  const [arriving, setArriving] = useState(false);
  const [reason, setReason] = useState('');
  const [confirming, setConfirming] = useState<'cancel' | 'release' | null>(null);
  const [demoLocation, setDemoLocation] = useState<Trip['current_location']>();

  useChannel(id ? `trip:${id}` : null, (msg) => {
    if (msg.event === 'location' && msg.data?.location) setDemoLocation(msg.data.location);
  });

  const { road, isRoad, kmLeft } = useTripRoad(id, demoLocation ?? trip?.current_location, !!trip && ['ASSIGNED', 'ACKNOWLEDGED', 'STARTED'].includes(trip.status));

  if (isLoading) return <TableSkeleton rows={4} />;
  if (!trip) return <ErrorState title={say('Could not open this trip')} message={error?.message ?? ''} onRetry={() => refetch()} />;

  const position = demoLocation ?? trip.current_location;
  const stops = trip.stops.flatMap((stop) => (stop.location ? [{ ...stop, location: stop.location }] : []));
  const centre = position ?? stops[0]?.location;
  const waiting = trip.stops.filter((stop) => stop.status !== 'COMPLETED' && stop.status !== 'SKIPPED');
  const next = trip.status === 'STARTED' ? waiting.find((stop) => stop.type !== 'HUB' && stop.status === 'PLANNED') : undefined;
  const notStarted = trip.status === 'ASSIGNED' || trip.status === 'ACKNOWLEDGED';
  const tolerance = settings?.variance_tolerance_pct ?? 2;
  const variance = trip.variance_percent;
  const tooDifferent = variance != null && Math.abs(variance) > tolerance;
  const problem = cancel.error ?? close.error ?? release.error;

  const confirm = () => {
    const done = { onSuccess: () => setConfirming(null) };
    if (confirming === 'cancel') cancel.mutate(trip.id, done);
    else release.mutate(trip, done);
  };

  const collecting = trip.type !== 'LAST_MILE';
  const facts: { label: string; value: string; note?: string; alert?: boolean }[] = [
    { label: say('Driver'), value: trip.driver?.name ?? say('Not recorded'), note: trip.driver?.phone },
    { label: say('Vehicle'), value: trip.vehicle?.reg_no ?? say('Not recorded'), note: trip.vehicle && `${trip.vehicle.type}, ${trip.vehicle.capacity_kg} kg` },
    {
      label: collecting ? say('Collected') : say('To deliver'),
      value: `${collecting ? trip.total_actual_kg ?? 0 : trip.total_planned_kg} kg`,
      note: collecting ? say('Planned {kg} kg', { kg: trip.total_planned_kg }) : undefined,
    },
    ...(collecting ? [{
      label: say('Weighed at hub'),
      value: trip.hub_weighed_kg == null ? say('Not weighed yet') : `${trip.hub_weighed_kg} kg`,
      note: variance == null ? undefined : say(tooDifferent ? '{percent}% against the driver, more than the {allowed}% allowed' : '{percent}% against the driver', { percent: `${variance > 0 ? '+' : ''}${variance}`, allowed: tolerance }),
      alert: tooDifferent,
    }] : []),
  ];

  return (
    <div className="space-y-5">
      <button type="button" onClick={() => navigate('/admin/trips')} className="min-h-[40px] flex items-center gap-1.5 text-sm font-bold text-slate-500 hover:text-slate-900">
        <ArrowLeft className="h-4 w-4" />
        {say('All trips')}
      </button>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-3">
            <h2 className="text-2xl font-black">{say(TITLES[trip.type])}</h2>
            <TripStatusPill status={trip.status} />
          </div>
          <p className="text-sm text-slate-500 mt-1">{[trip.origin_name, trip.destination_name].filter(Boolean).join(' → ')} #{trip.id.slice(0, 13)}{kmLeft != null && trip.status === 'STARTED' && `, ${say('{km} km of road left', { km: kmLeft.toFixed(kmLeft < 10 ? 1 : 0) })}`}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <CallButton variant="outline" name={trip.driver?.name} phone={trip.driver?.phone} label={say('Call driver')} />
          {notStarted && <Button variant="destructive" className="h-11" onClick={() => setConfirming('cancel')}>{say('Cancel trip')}</Button>}
          {trip.status === 'STARTED' && waiting.length > 0 && (
            <Button variant="destructive" className="h-11" onClick={() => setConfirming('release')}>{say(waiting.length === 1 ? 'Move {n} remaining stop' : 'Move {n} remaining stops', { n: waiting.length })}</Button>
          )}
          {trip.status === 'RETURNED' && <Button className="h-11" disabled={close.isPending} onClick={() => close.mutate(trip.id)}>{say('Close trip')}</Button>}
        </div>
      </div>

      {problem && <Notice tone="error">{problem.message}</Notice>}

      <dl className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        {facts.map(({ label, value, note, alert }) => (
          <div key={label} className={`p-4 rounded-2xl border ${alert ? 'bg-red-50 border-red-200 text-red-900 dark:bg-red-950/40 dark:border-red-800 dark:text-red-200' : 'bg-white border-slate-200 dark:bg-slate-900 dark:border-slate-800'}`}>
            <dt className="text-sm text-slate-500">{label}</dt>
            <dd className="font-black mt-1">{value}</dd>
            {note && <dd className="text-sm mt-0.5">{note}</dd>}
          </div>
        ))}
      </dl>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_420px] items-start">
        <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          {centre ? (
            <LiveMap
              center={centre}
              zoom={12}
              vehicles={position ? [{ id: trip.vehicle_id, name: trip.driver?.name, location: position, speed_kmh: position.speed_kmh }] : []}
              stops={stops}
              routePolyline={road}
              routeIsRoad={isRoad}
              followVehicle
              className="h-[360px] lg:h-[560px] w-full"
            />
          ) : (
            <p className="p-10 text-center text-sm text-slate-500">{say('No locations recorded for this trip.')}</p>
          )}
        </div>
        <section className="rounded-2xl p-5 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 lg:max-h-[562px] overflow-y-auto">
          <h3 className="font-black mb-4">{say('Stops')}</h3>
          <TripTimeline stops={trip.stops} />
          {next && (
            <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800">
              <p className="text-sm text-slate-500">{say('If the driver is at {place} but the phone has no GPS signal:', { place: next.name })}</p>
              <Button variant="outline" size="sm" className="mt-2" onClick={() => { setReason(''); setArriving(true); }}>{say('Record the arrival')}</Button>
            </div>
          )}
        </section>
      </div>

      {arriving && next && (
        <FormDialog
          title={say('Arrived at {place}?', { place: next.name })}
          description={say('Call the driver first. The reason is kept with the trip.')}
          submitLabel={say('Record the arrival')}
          save={arrive}
          onSubmit={() => arrive.mutate({ tripId: trip.id, stop: next, reason: reason.trim() }, { onSuccess: () => setArriving(false) })}
          onClose={() => setArriving(false)}
        >
          <TextField label={say('Reason')} required minLength={3} maxLength={200} placeholder={say('No GPS signal at the farm, confirmed by phone')} value={reason} onChange={setReason} />
        </FormDialog>
      )}

      <Dialog open={confirming !== null} onOpenChange={() => setConfirming(null)}>
        <DialogHeader>
          <DialogTitle>{confirming === 'cancel' ? say('Cancel this trip?') : say('Move the remaining stops?')}</DialogTitle>
          <DialogDescription>
            {confirming === 'cancel'
              ? say('All its stops go back to dispatch, ready for another trip.')
              : say('The stops the driver has not finished go back to dispatch, ready for another driver. Finished stops stay as they are.')}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setConfirming(null)}>{say('Keep it as it is')}</Button>
          <Button variant="destructive" disabled={cancel.isPending || release.isPending} onClick={confirm}>
            {confirming === 'cancel' ? say('Cancel trip') : say('Move stops')}
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
};
