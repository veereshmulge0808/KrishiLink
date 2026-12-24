import { LatLng } from '../types';
import { ApiError } from './api/client';

/** Where this phone is now. Fails with a message the user can act on. */
export function currentPosition(): Promise<LatLng & { accuracy_m: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new ApiError('LOCATION_REQUIRED', 'This device cannot share its location'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude, accuracy_m: coords.accuracy }),
      ({ code, PERMISSION_DENIED }) =>
        reject(new ApiError('LOCATION_REQUIRED', code === PERMISSION_DENIED
          ? 'Allow location for this site, then try again'
          : 'No GPS signal. Move to an open place and try again')),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 10_000 },
    );
  });
}
