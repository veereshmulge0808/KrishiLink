import React from 'react';
import { CheckCircle2, Navigation, RotateCcw, Warehouse } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Trip, TripStop } from '../../types';
import { Button } from '../ui/button';

interface StatusStepperProps {
  trip: Trip;
  /** The next stop that is not finished, if any */
  stop?: TripStop;
  busy?: boolean;
  onStart: () => void;
  onArrive: () => void;
  onOpenStop: () => void;
  onReachedHub: () => void;
  onReturn: () => void;
}

/** One large button with the driver's next step. */
export const StatusStepper: React.FC<StatusStepperProps> = ({
  trip, stop, busy = false, onStart, onArrive, onOpenStop, onReachedHub, onReturn,
}) => {
  const { i18n } = useTranslation();
  const isKn = i18n.language === 'kn';

  const next = (() => {
    switch (trip.status) {
      case 'ASSIGNED':
      case 'ACKNOWLEDGED':
        return { label: isKn ? 'ಟ್ರಿಪ್ ಪ್ರಾರಂಭಿಸಿ' : 'Start trip', Icon: Navigation, colour: 'bg-emerald-600 hover:bg-emerald-700', action: onStart };
      case 'STARTED':
        if (stop && stop.type !== 'HUB') {
          return stop.status === 'ARRIVED' || stop.status === 'IN_PROGRESS'
            ? {
                label: stop.type === 'PICKUP'
                  ? isKn ? 'ತೂಕ ದಾಖಲಿಸಿ' : 'Record the weight'
                  : isKn ? 'ಡೆಲಿವರಿ ದಾಖಲಿಸಿ' : 'Record the delivery',
                Icon: CheckCircle2, colour: 'bg-emerald-600 hover:bg-emerald-700', action: onOpenStop,
              }
            : { label: isKn ? 'ಸ್ಥಳ ತಲುಪಿದ್ದೇನೆ' : 'I have arrived', Icon: Navigation, colour: 'bg-blue-600 hover:bg-blue-700', action: onArrive };
        }
        return trip.type === 'LAST_MILE'
          ? { label: isKn ? 'ಟ್ರಿಪ್ ಮುಗಿಸಿ' : 'Finish trip', Icon: RotateCcw, colour: 'bg-slate-900 hover:bg-black', action: onReturn }
          : { label: isKn ? 'ಹಬ್ ತಲುಪಿದ್ದೇನೆ' : 'I have reached the hub', Icon: Warehouse, colour: 'bg-blue-600 hover:bg-blue-700', action: onReachedHub };
      case 'AT_HUB':
        return { label: isKn ? 'ಟ್ರಿಪ್ ಮುಗಿಸಿ' : 'Finish trip', Icon: RotateCcw, colour: 'bg-slate-900 hover:bg-black', action: onReturn };
      default:
        return null;
    }
  })();

  if (!next) {
    return (
      <p className="p-4 rounded-2xl bg-slate-100 dark:bg-slate-800 text-center font-bold">
        {trip.status === 'CANCELLED'
          ? isKn ? 'ಈ ಟ್ರಿಪ್ ರದ್ದಾಗಿದೆ' : 'This trip was cancelled'
          : trip.status === 'INCIDENT'
            ? isKn ? 'ತಂಡವನ್ನು ಸಂಪರ್ಕಿಸಿ' : 'An incident is open. Contact the operations team'
            : isKn ? 'ಟ್ರಿಪ್ ಮುಗಿದಿದೆ' : 'Trip finished'}
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <Button onClick={next.action} disabled={busy} size="xl" className={`w-full text-white font-black ${next.colour}`}>
        <next.Icon className="h-6 w-6 mr-2" />
        {next.label}
      </Button>
      {trip.status === 'AT_HUB' && (
        <p className="text-sm text-center text-slate-500">
          {isKn ? 'ಹಬ್ ಸಿಬ್ಬಂದಿ ತೂಕ ದಾಖಲಿಸಿದ ನಂತರ ಮುಗಿಸಬಹುದು.' : 'You can finish after the hub staff record the weight.'}
        </p>
      )}
    </div>
  );
};
