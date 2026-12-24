import React from 'react';
import { useSay } from '../../i18n/say';
import { TripStatus } from '../../types';
import { TRIP_STATUS_LABELS } from '../../lib/constants';

interface TripStatusPillProps {
  status: TripStatus;
  className?: string;
}

export const TripStatusPill: React.FC<TripStatusPillProps> = ({ status, className = '' }) => {
  const say = useSay();
  const styles: Record<TripStatus, string> = {
    ASSIGNED: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950 dark:text-blue-300',
    ACKNOWLEDGED: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950 dark:text-blue-300',
    STARTED: 'bg-sign-400 text-ink border-sign-400',
    AT_HUB: 'bg-green-50 text-green-800 border-green-200 dark:bg-green-950 dark:text-green-300',
    RETURNED: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300',
    CLOSED: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400',
    CANCELLED: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950 dark:text-red-300',
    INCIDENT: 'bg-red-100 text-red-800 border-red-300 dark:bg-red-900 dark:text-red-200 font-bold',
  };

  return (
    <span
      className={`inline-flex items-center px-2.5 py-1 rounded text-sm font-semibold border ${
        styles[status] || styles.ASSIGNED
      } ${className}`}
    >
      {TRIP_STATUS_LABELS[status] ? say(TRIP_STATUS_LABELS[status]) : status}
    </span>
  );
};
