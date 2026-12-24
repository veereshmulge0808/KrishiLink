import { useEffect, useState } from 'react';
import { reportDriverLocation } from '../../lib/api';
import { API_DEMO_MODE } from '../../lib/api/client';

const SEND_EVERY_MS = 10_000;

/** Sends the phone's position while a trip is running. Returns a message when that is not possible. */
export function useTripGps(tripId: string | undefined): string | null {
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    if (API_DEMO_MODE || !tripId) return;
    if (!navigator.geolocation) {
      setError('This phone cannot share its location.');
      return;
    }
    let lastSent = 0;
    const watch = navigator.geolocation.watchPosition(
      ({ coords }) => {
        setError(null);
        if (Date.now() - lastSent < SEND_EVERY_MS) return;
        lastSent = Date.now();
        // A missed position is replaced by the next one, so failures are not queued.
        reportDriverLocation({
          trip_id: tripId,
          lat: coords.latitude,
          lng: coords.longitude,
          accuracy_m: coords.accuracy,
          speed_kmh: coords.speed == null ? undefined : Math.min(150, coords.speed * 3.6),
          heading: coords.heading == null || Number.isNaN(coords.heading) ? undefined : coords.heading,
        }).catch(() => undefined);
      },
      (failure) =>
        setError(
          failure.code === failure.PERMISSION_DENIED
            ? 'Location is off. Allow location on this phone so the hub and farmers can see the vehicle.'
            : 'Waiting for a GPS signal.',
        ),
      { enableHighAccuracy: true, maximumAge: 5_000, timeout: 30_000 },
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [tripId]);

  return error;
}
