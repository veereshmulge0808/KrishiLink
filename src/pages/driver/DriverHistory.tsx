import React from 'react';
import { History } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '../../components/common/EmptyState';
import { ErrorState } from '../../components/common/ErrorState';
import { CardSkeleton } from '../../components/common/Skeletons';
import { TripStatusPill } from '../../components/trip/TripStatusPill';
import { useDriverTrips } from '../../features/trips/hooks';
import { formatDate } from '../../lib/format';
import { Trip } from '../../types';

const utc = (value: string) => Date.parse(/Z|[+-]\d\d:\d\d$/.test(value) ? value : `${value}Z`);

function duration(trip: Trip): string {
  if (!trip.start_time || !trip.end_time) return '';
  const minutes = Math.round((utc(trip.end_time) - utc(trip.start_time)) / 60_000);
  return minutes >= 0 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : '';
}

export const DriverHistory: React.FC = () => {
  const { i18n } = useTranslation();
  const isKn = i18n.language === 'kn';
  const { data: trips = [], isLoading, error, refetch } = useDriverTrips(false);

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl sm:text-2xl font-black">{isKn ? 'ಹಿಂದಿನ ಟ್ರಿಪ್‌ಗಳು' : 'Past trips'}</h2>

      {isLoading ? (
        <CardSkeleton count={3} />
      ) : error ? (
        <ErrorState title={isKn ? 'ಇತಿಹಾಸ ತೆರೆಯಲಾಗಲಿಲ್ಲ' : 'Could not load your past trips'} message={error.message} onRetry={() => refetch()} />
      ) : trips.length === 0 ? (
        <EmptyState
          icon={<History className="h-8 w-8" />}
          title={isKn ? 'ಇನ್ನೂ ಟ್ರಿಪ್ ಮುಗಿದಿಲ್ಲ' : 'No finished trips yet'}
          description={isKn ? 'ಮುಗಿದ ಟ್ರಿಪ್‌ಗಳು ಇಲ್ಲಿ ಕಾಣುತ್ತವೆ.' : 'Trips you finish are listed here.'}
        />
      ) : (
        <div className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(min(100%,23rem),1fr))]">
          {trips.map((trip) => {
            const done = trip.stops.filter((stop) => stop.status === 'COMPLETED').length;
            const kg = trip.type === 'LAST_MILE' ? trip.total_planned_kg : trip.total_actual_kg;
            return (
              <article key={trip.id} className="p-4 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="font-black">{formatDate(trip.end_time ?? trip.date)}</h3>
                  <TripStatusPill status={trip.status} />
                </div>
                <p className="text-sm text-slate-500">
                  {trip.type === 'LAST_MILE' ? (isKn ? 'ಡೆಲಿವರಿ' : 'Deliveries') : trip.type === 'FIRST_MILE' ? (isKn ? 'ಸಂಗ್ರಹ' : 'Collection') : isKn ? 'ವರ್ಗಾವಣೆ' : 'Transfer'}
                  {trip.vehicle && ` · ${trip.vehicle.reg_no}`}
                </p>
                <p className="text-sm font-bold">
                  {done}/{trip.stops.length} {isKn ? 'ನಿಲುಗಡೆ' : 'stops done'}
                  {kg ? ` · ${kg} kg` : ''}
                  {duration(trip) && ` · ${duration(trip)}`}
                </p>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
