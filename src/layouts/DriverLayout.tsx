import React, { useEffect, useState } from 'react';
import { History, MapPinOff, RefreshCw, Truck, User, WifiOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { offlineQueue } from '../lib/offlineQueue';
import { useCrops } from '../features/catalog/hooks';
import { useDriverTrips, useOfflineQueue } from '../features/trips/hooks';
import { useTripGps } from '../features/trips/useTripGps';
import { PortalLayout, PortalTab } from './PortalLayout';

export const DriverLayout: React.FC = () => {
  const { i18n } = useTranslation();
  const isKn = i18n.language === 'kn';
  const queue = useOfflineQueue();
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  useCrops(); // fetched before the driver leaves the network: the weighing form needs the crop names

  useEffect(() => {
    const update = () => setIsOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  // While a trip is running, share the vehicle's position from any driver page.
  const { data: trips = [] } = useDriverTrips();
  const gpsError = useTripGps(trips.find((trip) => trip.status === 'STARTED')?.id);

  const icon = 'h-5 w-5';
  const tabs: PortalTab[] = [
    { label: isKn ? 'ಟ್ರಿಪ್‌ಗಳು' : 'Trips', path: '/driver', icon: <Truck className={icon} />, alsoActiveFor: ['/driver/trip/'] },
    { label: isKn ? 'ಇತಿಹಾಸ' : 'History', path: '/driver/history', icon: <History className={icon} /> },
    { label: isKn ? 'ಪ್ರೊಫೈಲ್' : 'Profile', path: '/driver/profile', icon: <User className={icon} /> },
  ];

  const banner = (
    <>
      {(!isOnline || queue.pending > 0) && (
        <div className="bg-amber-400 text-slate-950 px-4 sm:px-6 py-2 text-sm font-bold" role="status">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
            <span className="flex items-center gap-2">
              {!isOnline && <WifiOff className="h-4 w-4 shrink-0" />}
              {!isOnline && (isKn ? 'ನೆಟ್‌ವರ್ಕ್ ಇಲ್ಲ.' : 'No network.')}{' '}
              {queue.pending > 0 &&
                (isKn ? `${queue.pending} ದಾಖಲೆ ಕಳುಹಿಸಬೇಕಿದೆ` : `${queue.pending} saved on this phone, waiting to send`)}
            </span>
            {queue.pending > 0 && (
              <button
                type="button"
                onClick={() => void offlineQueue.processQueue()}
                disabled={queue.sending}
                className="px-3 py-1.5 rounded-lg bg-slate-950 text-white text-xs flex items-center gap-1.5 disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${queue.sending ? 'animate-spin' : ''}`} />
                {isKn ? 'ಈಗ ಕಳುಹಿಸಿ' : 'Send now'}
              </button>
            )}
          </div>
        </div>
      )}
      {queue.rejected.length > 0 && (
        <div className="bg-red-600 text-white px-4 sm:px-6 py-2 text-sm" role="alert">
          <div className="max-w-7xl mx-auto flex items-start justify-between gap-3">
            <span>
              <strong>{isKn ? 'ದಾಖಲಾಗಲಿಲ್ಲ: ' : 'Not accepted: '}</strong>
              {queue.rejected.map((item) => `${item.label} (${item.reason})`).join('; ')}
            </span>
            <button type="button" onClick={() => offlineQueue.clearRejected()} className="underline font-bold shrink-0">
              {isKn ? 'ಸರಿ' : 'OK'}
            </button>
          </div>
        </div>
      )}
      {gpsError && (
        <div className="bg-slate-800 text-white px-4 sm:px-6 py-2 text-sm" role="status">
          <span className="max-w-7xl mx-auto flex items-center gap-2">
            <MapPinOff className="h-4 w-4 shrink-0" />
            {isKn ? 'ಸ್ಥಳ ಹಂಚಿಕೆ ಆಗುತ್ತಿಲ್ಲ. ಫೋನ್‌ನಲ್ಲಿ ಲೊಕೇಶನ್ ಅನುಮತಿ ನೀಡಿ.' : gpsError}
          </span>
        </div>
      )}
    </>
  );

  return (
    <PortalLayout
      subtitle={isKn ? 'ಚಾಲಕರ ಸೇವೆ' : 'Driver'}
      homePath="/driver"
      tabs={tabs}
      banner={banner}
    />
  );
};
