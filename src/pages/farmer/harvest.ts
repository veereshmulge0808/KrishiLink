import { hourInKarnataka } from '../../components/road/sky';
import { ApiError } from '../../lib/api/client';
import { getIstDateString } from '../../lib/format';

/** Harvest for a day is listed until 6 pm the evening before. */
export const LISTING_CUTOFF_HOUR = 18;

/** The next two days that can still be listed */
export const openDays = () => {
  const first = hourInKarnataka() < LISTING_CUTOFF_HOUR ? 1 : 2;
  return [getIstDateString(first), getIstDateString(first + 1)];
};

export function dayLabel(date: string, isKn: boolean): string {
  if (date === getIstDateString(0)) return isKn ? 'ಇಂದು' : 'Today';
  if (date === getIstDateString(1)) return isKn ? 'ನಾಳೆ' : 'Tomorrow';
  return new Date(`${date}T12:00:00+05:30`).toLocaleDateString(isKn ? 'kn-IN' : 'en-IN', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
}

/** Look of a button that is one of a few choices */
export const choice = (on: boolean) =>
  `min-h-[48px] rounded-lg border px-4 font-medium ${on ? 'border-ink bg-ink text-white dark:border-white dark:bg-white dark:text-ink' : 'border-slate-300 bg-white hover:border-ink dark:border-slate-600 dark:bg-slate-800'}`;

export const errorText = (error: unknown, fallback: string) =>
  error instanceof ApiError || (error instanceof Error && error.message) ? (error as Error).message : fallback;
