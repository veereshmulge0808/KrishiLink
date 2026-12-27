/** When the lists for the next day close, as "18:00". The team sets both in Settings. */
export interface ClosingTimes {
  /** Farmers list their harvest until then */
  listing: string;
  /** Kitchens order until then */
  order: string;
}

const parts = (time: string) => time.split(':').map(Number);

/** "18:30" as an hour of the day: 18.5 */
export const hourOf = (time: string) => {
  const [hour, minute] = parts(time);
  return hour + minute / 60;
};

/** "18:30" the way people say it: 6:30 pm, ಸಂಜೆ 6:30 */
export function sayTime(time: string, isKn: boolean): string {
  const [hour, minute] = parts(time);
  const short = `${hour % 12 || 12}${minute ? `:${String(minute).padStart(2, '0')}` : ''}`;
  if (!isKn) return `${short} ${hour < 12 ? 'am' : 'pm'}`;
  const part = hour < 4 || hour >= 20 ? 'ರಾತ್ರಿ' : hour < 12 ? 'ಬೆಳಿಗ್ಗೆ' : hour < 16 ? 'ಮಧ್ಯಾಹ್ನ' : 'ಸಂಜೆ';
  return `${part} ${short}`;
}
