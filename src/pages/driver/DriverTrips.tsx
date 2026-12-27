import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Truck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '../../components/common/EmptyState';
import { ErrorState } from '../../components/common/ErrorState';
import { Notice } from '../../components/common/Notice';
import { CardSkeleton } from '../../components/common/Skeletons';
import { TripStatusPill } from '../../components/trip/TripStatusPill';
import { Button } from '../../components/ui/button';
import { useMyDriverProfile, useSetDuty } from '../../features/accounts/hooks';
import { useAcknowledgeTrip, useDriverTrips } from '../../features/trips/hooks';
import { formatDate } from '../../lib/format';

export const DriverTrips: React.FC = () => {
  const navigate = useNavigate();
  const { i18n } = useTranslation();
  const isKn = i18n.language === 'kn';
  const { data: trips = [], isLoading, error, refetch } = useDriverTrips();
  const { data: profile } = useMyDriverProfile();
  const setDuty = useSetDuty();
  const acknowledge = useAcknowledgeTrip();

  const kinds: Record<string, string> = isKn
    ? { FIRST_MILE: 'ರೈತರಿಂದ ಸಂಗ್ರಹ', LAST_MILE: 'ಖರೀದಿದಾರರಿಗೆ ಡೆಲಿವರಿ', TRANSFER: 'ಹಬ್ ವರ್ಗಾವಣೆ', MIDDLE_MILE: 'ಹಬ್ ವರ್ಗಾವಣೆ' }
    : { FIRST_MILE: 'Farm collection', LAST_MILE: 'Deliveries to buyers', TRANSFER: 'Hub transfer', MIDDLE_MILE: 'Hub transfer' };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-black">{isKn ? 'ನಿಮ್ಮ ಟ್ರಿಪ್‌ಗಳು' : 'Your trips'}</h2>
          <p className="text-sm text-slate-500">{isKn ? 'ತಂಡ ನಿಮಗೆ ನೀಡಿದ ಟ್ರಿಪ್‌ಗಳು' : 'Trips given to you by the operations team'}</p>
        </div>
        {profile && (
          <button
            type="button"
            role="switch"
            aria-checked={profile.on_duty}
            disabled={setDuty.isPending}
            onClick={() => setDuty.mutate(!profile.on_duty)}
            className="flex items-center gap-3 min-h-[44px] px-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold text-sm"
          >
            <span className={`relative h-6 w-11 rounded-full transition-colors ${profile.on_duty ? 'bg-green-600' : 'bg-slate-300 dark:bg-slate-600'}`}>
              <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${profile.on_duty ? 'left-[22px]' : 'left-0.5'}`} />
            </span>
            {profile.on_duty ? (isKn ? 'ಕೆಲಸದಲ್ಲಿದ್ದೇನೆ' : 'On duty') : isKn ? 'ಕೆಲಸದಲ್ಲಿಲ್ಲ' : 'Off duty'}
          </button>
        )}
      </div>

      {setDuty.error && <Notice tone="error">{setDuty.error.message}</Notice>}
      {acknowledge.error && <Notice tone="error">{acknowledge.error.message}</Notice>}

      {isLoading ? (
        <CardSkeleton count={3} />
      ) : error && trips.length === 0 ? (
        <ErrorState title={isKn ? 'ಟ್ರಿಪ್‌ಗಳು ಸಿಗಲಿಲ್ಲ' : 'Could not load your trips'} message={error.message} onRetry={() => refetch()} />
      ) : trips.length === 0 ? (
        <EmptyState
          icon={<Truck className="h-8 w-8" />}
          title={isKn ? 'ಈಗ ಯಾವುದೇ ಟ್ರಿಪ್ ಇಲ್ಲ' : 'No trips right now'}
          description={
            profile && !profile.on_duty
              ? isKn ? 'ಟ್ರಿಪ್ ಪಡೆಯಲು "ಕೆಲಸದಲ್ಲಿದ್ದೇನೆ" ಆನ್ ಮಾಡಿ.' : 'Switch to "On duty" so the team can give you a trip.'
              : isKn ? 'ಹೊಸ ಟ್ರಿಪ್ ಬಂದಾಗ ಇಲ್ಲಿ ಕಾಣುತ್ತದೆ.' : 'A new trip appears here as soon as the team assigns it.'
          }
        />
      ) : (
        <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(min(100%,23rem),1fr))]">
          {trips.map((trip) => {
            const done = trip.stops.filter((stop) => stop.status === 'COMPLETED' || stop.status === 'SKIPPED').length;
            return (
              <article key={trip.id} className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col gap-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-black text-lg leading-tight">{kinds[trip.type] ?? trip.type}</h3>
                    <p className="text-sm text-slate-500">
                      {formatDate(trip.date)}{trip.vehicle && ` · ${trip.vehicle.reg_no}`}
                    </p>
                  </div>
                  <TripStatusPill status={trip.status} />
                </div>

                <p className="font-bold">
                  {trip.stops.length} {isKn ? 'ನಿಲುಗಡೆ' : trip.stops.length === 1 ? 'stop' : 'stops'} · {trip.total_planned_kg} kg
                  {done > 0 && <span className="text-green-700 dark:text-green-400"> · {done} {isKn ? 'ಮುಗಿದಿದೆ' : 'done'}</span>}
                </p>

                <ol className="text-sm space-y-1.5">
                  {trip.origin_name && <li className="text-slate-500">{isKn ? 'ಇಲ್ಲಿಂದ' : 'From'} {trip.origin_name}</li>}
                  {trip.stops.slice(0, 4).map((stop) => (
                    <li key={stop.id} className="flex justify-between gap-3">
                      <span className="truncate">{stop.seq}. {stop.name}</span>
                      <span className="font-bold shrink-0">{stop.expected_kg ? `${stop.expected_kg} kg` : ''}</span>
                    </li>
                  ))}
                  {trip.stops.length > 4 && <li className="text-slate-500">+{trip.stops.length - 4} {isKn ? 'ಇನ್ನಷ್ಟು' : 'more'}</li>}
                  {trip.destination_name && <li className="text-slate-500">{isKn ? 'ಇಲ್ಲಿಗೆ' : 'To'} {trip.destination_name}</li>}
                </ol>

                <div className="flex flex-wrap gap-2 mt-auto">
                  {trip.status === 'ASSIGNED' && (
                    <Button variant="outline" disabled={acknowledge.isPending} onClick={() => acknowledge.mutate(trip.id)} className="flex-1 h-11 font-bold">
                      {isKn ? 'ಒಪ್ಪಿದೆ' : 'Accept'}
                    </Button>
                  )}
                  <Button onClick={() => navigate(`/driver/trip/${trip.id}`)} className="flex-1 h-11 bg-blue-600 hover:bg-blue-700 text-white font-bold">
                    {isKn ? 'ಟ್ರಿಪ್ ತೆರೆಯಿರಿ' : 'Open trip'}
                    <ArrowRight className="h-4 w-4 ml-1.5" />
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
