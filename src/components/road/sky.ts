type Stops = [hour: number, colour: string][];

const TOP: Stops = [
  [0, '#0b1038'], [4.8, '#0f1646'], [5.7, '#3f4f8f'], [6.4, '#5c86c4'], [8, '#3f9fdc'], [16, '#3f9fdc'],
  [17.6, '#7a6fae'], [18.4, '#6b3f7d'], [19.2, '#2b2263'], [20.5, '#0f1548'], [24, '#0b1038'],
];
const BOTTOM: Stops = [
  [0, '#20265f'], [4.8, '#343a77'], [5.7, '#f59a5b'], [6.4, '#ffd08a'], [8, '#d8f0f7'], [16, '#d8f0f7'],
  [17.6, '#ffc56b'], [18.4, '#f0874b'], [19.2, '#a9486a'], [20.5, '#2d2a6c'], [24, '#20265f'],
];
const HILLS: Stops = [
  [0, '#151843'], [4.8, '#1d2150'], [5.7, '#6d5f8c'], [7, '#7fa6b4'], [16, '#7fb0b8'], [18.4, '#7b4666'], [19.4, '#2f2456'], [21, '#151843'], [24, '#151843'],
];
const FIELDS: Stops = [
  [0, '#10263a'], [4.8, '#12303a'], [5.8, '#3c5f3a'], [7, '#5fa03c'], [16, '#5fa03c'], [18.4, '#5a5a2c'], [19.6, '#1c2f3a'], [24, '#10263a'],
];

const parts = (colour: string) => [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16));

function ramp(stops: Stops, hour: number): string {
  let i = 0;
  while (i < stops.length - 2 && hour > stops[i + 1][0]) i += 1;
  const [[from, a], [to, b]] = [stops[i], stops[i + 1]];
  const share = Math.max(0, Math.min(1, (hour - from) / (to - from)));
  const end = parts(b);
  return `rgb(${parts(a).map((value, n) => Math.round(value + (end[n] - value) * share)).join()})`;
}

const between = (value: number, from: number, to: number) => Math.max(0, Math.min(1, (value - from) / (to - from)));

/** What the sky looks like over Kolar at an hour of the day (0–24). */
export function skyAt(time: number) {
  const hour = ((time % 24) + 24) % 24;
  const night = hour < 12 ? 1 - between(hour, 4.9, 6.1) : between(hour, 18.5, 20);
  // The sun climbs from the hills in the morning and goes back behind them in the evening
  const sun = hour < 12 ? between(hour, 5.9, 9) : 1 - between(hour, 15.5, 18.6);
  return {
    top: ramp(TOP, hour), bottom: ramp(BOTTOM, hour), hills: ramp(HILLS, hour), fields: ramp(FIELDS, hour),
    night, sun, morning: hour < 12,
  };
}

/** Hours since midnight in Karnataka, with minutes as a fraction. */
export function hourInKarnataka(date = new Date()): number {
  const [hour, minute] = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .format(date).split(':').map(Number);
  return hour + minute / 60;
}

/** 19.5 as "7:30 pm" */
export function clockText(time: number, step = 1): string {
  const minutes = Math.round((((time % 24) + 24) % 24) * 60 / step) * step % 1440;
  const hour = Math.floor(minutes / 60);
  return `${hour % 12 || 12}:${String(minutes % 60).padStart(2, '0')} ${hour < 12 ? 'am' : 'pm'}`;
}
