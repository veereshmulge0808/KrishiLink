import { formatPaiseToRupees } from './format';

/** From this order weight on, every kilogram of the order costs this fee (paise per kg). */
export interface FeeStep { from_kg: number; per_kg: number }
export interface Fees {
  steps: FeeStep[];
  /** How much of the published price the farmer is paid */
  farmer_share_pct: number;
}

/** The step an order of this weight is on. */
export const stepFor = (steps: FeeStep[], kg: number): FeeStep | undefined => [...steps].reverse().find(({ from_kg }) => kg >= from_kg - 1e-6);

export const feeFor = (steps: FeeStep[], kg: number) => Math.round(kg * (stepFor(steps, kg)?.per_kg ?? 0));

/** "120 kg × ₹8", worked out from the bill itself, so an older order shows the fee it was placed with. */
export const feeSum = (kg: number, fee: number) => (kg > 0 ? `${Math.round(kg * 10) / 10} kg × ${formatPaiseToRupees(fee / kg)}` : '');
