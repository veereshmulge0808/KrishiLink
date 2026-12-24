import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Clock, MapPin, Truck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { CallButton } from '../../components/call/CallButton';
import { EmptyState } from '../../components/common/EmptyState';
import { ErrorState } from '../../components/common/ErrorState';
import { LiveMap } from '../../components/map/LiveMap';
import { useFarmerPickup } from '../../features/listings/hooks';
import { calculateDistanceKm } from '../../lib/geo';
import { useChannel } from '../../lib/realtime/useChannel';
import { Trip } from '../../types';

export const FarmerPickup: React.FC = () => {
  const { t, i18n } = useTranslation();
  const isKn = i18n.language === 'kn';
  const navigate = useNavigate();
  const { data: pickup, isLoading, error, refetch } = useFarmerPickup();
  const [demoLocation, setDemoLocation] = useState<Trip['current_location']>();

  useChannel(pickup ? `trip:${pickup.trip_id}` : null, (msg) => {
    if (msg.event === 'location' && msg.data?.location) setDemoLocation(msg.data.location);
  });

  if (isLoading) return <div className="p-8 text-center text-slate-500">{t('common.loading')}</div>;

  if (error) {
    return <ErrorState title={isKn ? 'ಪಿಕಪ್ ಮಾಹಿತಿ ಸಿಗಲಿಲ್ಲ' : 'Could not load your pickup'} message={error.message} onRetry={() => refetch()} />;
  }

  if (!pickup) {
    return (
      <EmptyState
        title={t('farmer.noPickupToday')}
        description={t('farmer.noPickupDesc')}
        icon={<Truck className="h-8 w-8 text-slate-400" />}
        actionLabel={isKn ? 'ಬೆಳೆ ಪೋಸ್ಟ್ ಮಾಡಿ' : 'Post a harvest'}
        onAction={() => navigate('/farmer')}
      />
    );
  }

  const vehicle = demoLocation ?? pickup.driver_location;
  const onTheWay = pickup.trip_status === 'STARTED';
  const arrived = pickup.status === 'ARRIVED' || pickup.status === 'IN_PROGRESS';
  const distance = vehicle && pickup.location ? calculateDistanceKm(vehicle, pickup.location) : null;

  const status = arrived
    ? isKn ? 'ವಾಹನ ನಿಮ್ಮ ತೋಟದಲ್ಲಿದೆ' : 'The vehicle is at your farm'
    : onTheWay
      ? isKn ? 'ವಾಹನ ಬರುತ್ತಿದೆ' : 'The vehicle is on its way'
      : isKn ? 'ವಾಹನ ನಿಗದಿಯಾಗಿದೆ, ಇನ್ನೂ ಹೊರಟಿಲ್ಲ' : 'Vehicle assigned, not started yet';

  const before = pickup.stops_before === 0
    ? isKn ? 'ಮುಂದಿನ ನಿಲುಗಡೆ ನಿಮ್ಮದು' : 'Your farm is the next stop'
    : isKn ? `ನಿಮಗಿಂತ ಮೊದಲು ${pickup.stops_before} ನಿಲುಗಡೆ` : `${pickup.stops_before} ${pickup.stops_before === 1 ? 'stop' : 'stops'} before yours`;

  const details = [
    { label: isKn ? 'ಬೆಳೆ' : 'Crop', value: isKn ? pickup.crop_name_kn ?? pickup.crop_name : pickup.crop_name },
    { label: isKn ? 'ನಿರೀಕ್ಷಿತ ತೂಕ' : 'Expected weight', value: pickup.expected_kg && `${pickup.expected_kg} kg` },
    { label: isKn ? 'ಹಬ್' : 'Goes to', value: pickup.destination_hub },
  ].filter(({ value }) => value);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl sm:text-2xl font-black">{status}</h2>
        {pickup.eta && (
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800 font-bold text-sm">
            <Clock className="h-4 w-4" />
            {isKn ? 'ಅಂದಾಜು ಸಮಯ' : 'Expected'} {pickup.eta}
          </span>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        <div className="rounded-3xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          {pickup.location ? (
            <LiveMap
              center={pickup.location}
              zoom={13}
              vehicles={vehicle ? [{ id: pickup.trip_id, name: pickup.driver.name ?? undefined, location: vehicle, speed_kmh: vehicle.speed_kmh }] : []}
              stops={[{ id: 'farm', type: 'PICKUP', name: isKn ? 'ನಿಮ್ಮ ತೋಟ' : 'Your farm', location: pickup.location, status: pickup.status }]}
              highlightId="farm"
              className="h-72 sm:h-96 lg:h-[calc(100vh-220px)] lg:min-h-[420px] w-full"
            />
          ) : (
            <p className="p-8 text-center text-sm text-slate-500">
              {isKn ? 'ನಿಮ್ಮ ತೋಟದ ಸ್ಥಳ ದಾಖಲಾಗಿಲ್ಲ.' : 'Your farm location is not recorded.'}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-4">
          <div className="p-4 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                <Truck className="h-6 w-6" />
              </div>
              <div className="min-w-0">
                <p className="font-black text-base truncate">{pickup.driver.name ?? (isKn ? 'ಚಾಲಕ' : 'Driver')}</p>
                <p className="text-sm text-slate-500">{[pickup.vehicle.reg_no, pickup.vehicle.type].filter(Boolean).join(' · ')}</p>
              </div>
            </div>
            <CallButton
              name={pickup.driver.name}
              phone={pickup.driver.phone}
              label={t('farmer.callDriver')}
              size="lg"
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-black"
            />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-300 flex items-start gap-2">
              <MapPin className="h-4 w-4 mt-0.5 shrink-0 text-emerald-600" />
              <span>
                {!arrived && before}
                {!arrived && distance != null && ` · ${distance.toFixed(1)} km ${isKn ? 'ದೂರ (ನೇರ)' : 'away in a straight line'}`}
                {!arrived && onTheWay && !vehicle && (isKn ? ' · ವಾಹನದ ಸ್ಥಳ ಇನ್ನೂ ಸಿಕ್ಕಿಲ್ಲ' : ' · vehicle position not received yet')}
                {arrived && (isKn ? 'ತೂಕವನ್ನು ನೀವೇ ನೋಡಿ ಖಚಿತಪಡಿಸಿ.' : 'Watch the scale and confirm the weight with the driver.')}
              </span>
            </p>
          </div>

          <dl className="p-4 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm space-y-2">
            {details.map(({ label, value }) => (
              <div key={label} className="flex justify-between gap-4">
                <dt className="text-slate-500">{label}</dt>
                <dd className="font-bold text-right">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </div>
  );
};
