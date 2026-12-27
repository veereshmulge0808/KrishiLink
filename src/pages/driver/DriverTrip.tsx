import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Compass } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ErrorState } from '../../components/common/ErrorState';
import { Notice } from '../../components/common/Notice';
import { LiveMap } from '../../components/map/LiveMap';
import { StatusStepper } from '../../components/trip/StatusStepper';
import { StopCard } from '../../components/trip/StopCard';
import { TripStatusPill } from '../../components/trip/TripStatusPill';
import { useArriveAtStop, useDriverTrip, useOfflineQueue, useReachedHub, useReturnTrip, useStartTrip } from '../../features/trips/hooks';
import { useTripRoad } from '../../features/tracking/hooks';
import { useChannel } from '../../lib/realtime/useChannel';
import { Trip } from '../../types';

export const DriverTrip: React.FC = () => {
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { i18n, t } = useTranslation();
  const isKn = i18n.language === 'kn';

  const { data: trip, isLoading, error, refetch } = useDriverTrip(id);
  const start = useStartTrip();
  const arrive = useArriveAtStop();
  const reachedHub = useReachedHub();
  const finish = useReturnTrip();
  const { pending } = useOfflineQueue();
  const [follow, setFollow] = useState(true);
  const [demoLocation, setDemoLocation] = useState<Trip['current_location']>();

  useChannel(id ? `trip:${id}` : null, (msg) => {
    if (msg.event === 'location' && msg.data?.location) setDemoLocation(msg.data.location);
  });

  const vehicleNow = demoLocation ?? trip?.current_location;
  const { road, isRoad, kmLeft } = useTripRoad(id, vehicleNow, !!trip && ['ASSIGNED', 'ACKNOWLEDGED', 'STARTED'].includes(trip.status));

  if (isLoading) return <div className="p-8 text-center text-slate-500">{t('common.loading')}</div>;
  if (!trip) {
    return <ErrorState title={isKn ? 'ಟ್ರಿಪ್ ತೆರೆಯಲಾಗಲಿಲ್ಲ' : 'Could not open this trip'} message={error?.message ?? ''} onRetry={() => refetch()} />;
  }

  const activeStop = trip.stops.find((stop) => stop.status !== 'COMPLETED' && stop.status !== 'SKIPPED');
  const openStop = (stopId: string) => navigate(`/driver/trip/${trip.id}/stop/${stopId}`);
  const vehicle = vehicleNow;
  const mapStops = trip.stops.flatMap((stop) => (stop.location ? [{ ...stop, location: stop.location }] : []));
  const centre = vehicle ?? (activeStop?.location || mapStops[0]?.location);
  const actions = [start, arrive, reachedHub, finish];
  const actionError = actions.find((action) => action.error)?.error;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => navigate('/driver')}
          aria-label={isKn ? 'ಹಿಂದೆ' : 'Back to trips'}
          className="h-11 w-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center justify-center"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="!text-[1.6rem]">
            {trip.type === 'LAST_MILE'
              ? isKn ? 'ಖರೀದಿದಾರರಿಗೆ ಡೆಲಿವರಿ' : 'Deliveries to buyers'
              : trip.type === 'FIRST_MILE'
                ? isKn ? 'ರೈತರಿಂದ ಸಂಗ್ರಹ' : 'Farm collection'
                : isKn ? 'ಹಬ್ ವರ್ಗಾವಣೆ' : 'Hub transfer'}
          </h2>
          <p className="text-sm text-slate-500 truncate">
            {[trip.origin_name, trip.destination_name].filter(Boolean).join(' → ') || trip.date}
            {trip.vehicle && ` · ${trip.vehicle.reg_no}`}
          </p>
        </div>
        <TripStatusPill status={trip.status} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_400px] 2xl:grid-cols-[minmax(0,1fr)_480px] lg:items-start">
        <div className="relative rounded-3xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 lg:sticky lg:top-24">
          {centre ? (
            <>
              <LiveMap
                center={centre}
                zoom={12}
                vehicles={vehicle ? [{ id: trip.vehicle_id, name: trip.driver?.name, location: vehicle, speed_kmh: vehicle.speed_kmh }] : []}
                stops={mapStops}
                routePolyline={road}
                routeIsRoad={isRoad}
                highlightId={activeStop?.id}
                followVehicle={follow}
                className="h-[28vh] min-h-[210px] lg:h-[calc(100vh-190px)] w-full"
              />
              <button
                type="button"
                onClick={() => setFollow(!follow)}
                aria-pressed={follow}
                className={`absolute top-3 left-14 z-[500] min-h-[44px] rounded-lg border px-3 text-sm font-semibold flex items-center gap-1.5 ${
                  follow ? 'border-ink bg-ink text-white' : 'border-slate-400 bg-white text-ink'
                }`}
              >
                <Compass className="h-4 w-4" />
                {isKn ? 'ವಾಹನ ಹಿಂಬಾಲಿಸಿ' : 'Follow vehicle'}
              </button>
            </>
          ) : (
            <p className="p-8 text-center text-sm text-slate-500">{isKn ? 'ನಕ್ಷೆಗೆ ಸ್ಥಳ ಮಾಹಿತಿ ಇಲ್ಲ' : 'No locations to show on the map yet'}</p>
          )}
        </div>

        <div className="flex flex-col gap-3">
          {actionError && <Notice tone="error">{actionError.message}</Notice>}
          {activeStop && <StopCard stop={activeStop} isCurrent kmLeft={kmLeft} onSelect={() => openStop(activeStop.id)} />}
          <StatusStepper
            trip={trip}
            stop={activeStop}
            busy={actions.some((action) => action.isPending)}
            unsent={pending > 0}
            onStart={() => start.mutate(trip)}
            onArrive={() => activeStop && arrive.mutate({ tripId: trip.id, stopId: activeStop.id })}
            onOpenStop={() => activeStop && openStop(activeStop.id)}
            onReachedHub={() => reachedHub.mutate(trip.id)}
            onReturn={() => finish.mutate(trip.id)}
          />
          {trip.stops.filter((stop) => stop.id !== activeStop?.id).map((stop) => (
            <StopCard key={stop.id} stop={stop} onSelect={() => openStop(stop.id)} />
          ))}
        </div>
      </div>
    </div>
  );
};
