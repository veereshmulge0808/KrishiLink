import { Crop, Order, OrderStatus } from '../types';

/** When the lorry can really be at a kitchen: it sets out at 4:30 am and leaves the hub about 7:45. Wide slots, so one lorry can serve several. */
export const DELIVERY_SLOTS = [
  { id: '08:30-11:30', label: '8:30 – 11:30 AM' },
  { id: '08:30-10:30', label: '8:30 – 10:30 AM' },
  { id: '09:30-11:30', label: '9:30 – 11:30 AM' },
];

/** "07:00-09:00" as "7:00 – 9:00 AM" */
export function slotLabel(slot: string): string {
  const known = DELIVERY_SLOTS.find(({ id }) => id === slot)?.label;
  const times = slot.match(/^(\d\d):(\d\d)-(\d\d):(\d\d)$/);
  if (known || !times) return known ?? slot;
  const [, fromHour, fromMinute, toHour, toMinute] = times;
  const half = (hour: string) => (Number(hour) < 12 ? 'AM' : 'PM');
  const clock = (hour: string, minute: string) => `${Number(hour) % 12 || 12}:${minute}`;
  const sameHalf = half(fromHour) === half(toHour);
  return `${clock(fromHour, fromMinute)}${sameHalf ? '' : ` ${half(fromHour)}`} – ${clock(toHour, toMinute)} ${half(toHour)}`;
}

type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

const STATUS: Partial<Record<OrderStatus, { en: string; kn: string; tone: Tone }>> = {
  PLACED: { en: 'Waiting for confirmation', kn: 'ಖಚಿತಪಡಿಸಲು ಬಾಕಿ', tone: 'warning' },
  CONFIRMED: { en: 'Confirmed', kn: 'ಖಚಿತವಾಗಿದೆ', tone: 'info' },
  ASSIGNED: { en: 'Driver assigned', kn: 'ಚಾಲಕ ನಿಗದಿ', tone: 'info' },
  OUT_FOR_DELIVERY: { en: 'On the way', kn: 'ದಾರಿಯಲ್ಲಿದೆ', tone: 'info' },
  DELIVERED: { en: 'Delivered', kn: 'ತಲುಪಿದೆ', tone: 'success' },
  CANCELLED: { en: 'Cancelled', kn: 'ರದ್ದಾಗಿದೆ', tone: 'neutral' },
};

export function orderStatusText(status: OrderStatus, isKn = false): { label: string; tone: Tone } {
  const found = STATUS[status];
  return found ? { label: isKn ? found.kn : found.en, tone: found.tone } : { label: status, tone: 'neutral' };
}

/** Paise per kg charged for a crop. Old demo data has only a range, so its middle is used. */
export const unitPrice = ({ price }: Crop) => price.reference ?? Math.round((price.low + price.high) / 2);

/** What an order line comes to at the weight that applies now: delivered, else confirmed, else ordered. */
export function lineTotals(item: Order['items'][number], status: OrderStatus) {
  const kg = item.delivered_kg ?? (status === 'PLACED' ? item.qty_kg : item.confirmed_kg ?? item.qty_kg);
  const price = item.price_per_kg_locked ?? item.price_per_kg ?? 0;
  return { kg, price, total: Math.round(kg * price) };
}
