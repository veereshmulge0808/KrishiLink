import React from 'react';
import { Check, ChevronRight, Navigation } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { TripStop } from '../../types';
import { Odometer } from '../common/Odometer';
import { CallButton } from '../call/CallButton';

interface StopCardProps {
  stop: TripStop;
  isCurrent?: boolean;
  /** Road left to this stop, shown on the next stop */
  kmLeft?: number | null;
  onSelect?: () => void;
}

const KINDS = {
  PICKUP: { en: 'Collect from farmer', kn: 'ರೈತರಿಂದ ಸಂಗ್ರಹ' },
  DELIVERY: { en: 'Deliver to buyer', kn: 'ಖರೀದಿದಾರರಿಗೆ ಡೆಲಿವರಿ' },
  HUB: { en: 'Hub', kn: 'ಹಬ್' },
};

/** One stop on the way. The next one is painted yellow and carries the buttons. */
export const StopCard: React.FC<StopCardProps> = ({ stop, isCurrent = false, kmLeft, onSelect }) => {
  const { t, i18n } = useTranslation();
  const isKn = i18n.language === 'kn';
  const done = stop.status === 'COMPLETED';
  const skipped = stop.status === 'SKIPPED';
  const kg = stop.receipt_lines?.reduce((sum, line) => sum + line.kg_received, 0) || stop.actual_kg || stop.expected_kg;
  // Without a pinned location, search for the written address.
  const target = stop.location ? `${stop.location.lat},${stop.location.lng}` : stop.address;
  const quiet = isCurrent ? 'text-ink' : 'text-slate-600 dark:text-slate-300';

  return (
    <article className={`rounded-2xl p-4 ${isCurrent ? 'bg-sign-400 text-ink' : 'border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'}`}>
      <div className="flex items-start gap-3">
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-lg font-bold ${done ? 'stamp bg-green-600 text-white' : isCurrent ? 'bg-ink text-white' : 'border-2 border-slate-400'}`}>
          {done ? <Check className="h-5 w-5" aria-label={isKn ? 'ಮುಗಿದಿದೆ' : 'Done'} /> : stop.seq}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-lg font-semibold leading-tight">
            {onSelect ? <button type="button" onClick={onSelect} className="min-h-[36px] text-left hover:underline">{stop.name}</button> : stop.name}
          </h3>
          <p className={`text-sm ${quiet}`}>{isKn ? KINDS[stop.type].kn : KINDS[stop.type].en}{skipped && (isKn ? ', ಬಿಡಲಾಗಿದೆ' : ', skipped')}</p>
          {!done && <p className={`text-sm ${quiet}`}>{stop.address}</p>}
        </div>
        <div className="shrink-0 text-right">
          <p className="text-lg font-bold tabular-nums">{kg} kg</p>
          {isCurrent && kmLeft != null
            ? <p className="font-medium tabular-nums"><Odometer>{kmLeft.toFixed(kmLeft < 10 ? 1 : 0)}</Odometer> km</p>
            : stop.eta && <p className={`text-sm ${quiet}`}>{stop.eta}</p>}
        </div>
      </div>
      {isCurrent && (
        <div className="mt-3 flex flex-wrap gap-2">
          {target && (
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(target)}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-lg bg-ink px-4 font-semibold text-white hover:bg-slate-700"
            >
              <Navigation className="h-5 w-5" />
              {t('common.navigate')}
            </a>
          )}
          <CallButton variant="outline" name={stop.name} phone={stop.phone} className="h-12 flex-1" />
          {onSelect && (
            <button type="button" onClick={onSelect} aria-label={isKn ? 'ನಿಲುಗಡೆ ತೆರೆಯಿರಿ' : 'Open this stop'} className="flex h-12 w-12 items-center justify-center rounded-lg border-2 border-ink hover:bg-sign-300"><ChevronRight className="h-6 w-6" /></button>
          )}
        </div>
      )}
    </article>
  );
};
