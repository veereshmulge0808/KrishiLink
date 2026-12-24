import React from 'react';
import { useSay } from '../../i18n/say';
import type { LatLng } from '../../types';
import { TextField } from './Field';

/** Reads "13.1362, 78.1292", the form in which map apps copy a position. */
export function parsePoint(text: string): LatLng | null {
  const match = text.trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (!match) return null;
  const point = { lat: Number(match[1]), lng: Number(match[2]) };
  return Math.abs(point.lat) <= 90 && Math.abs(point.lng) <= 180 ? point : null;
}

export const pointText = (point?: LatLng | null) => (point ? `${point.lat}, ${point.lng}` : '');

export const MapPointField: React.FC<{ value: string; onChange: (value: string) => void }> = ({ value, onChange }) => {
  const say = useSay();
  return (
    <TextField
      label={say('Position on the map')}
      placeholder="13.1362, 78.1292"
      hint={value && !parsePoint(value) ? say('Write latitude, then a comma, then longitude.') : say('Copy the position from a map app. Routes cannot be planned without it.')}
      value={value}
      onChange={onChange}
    />
  );
};
