import React from 'react';
import { Odometer } from '../common/Odometer';

export interface Figure {
  label: string;
  value: React.ReactNode;
  note?: React.ReactNode;
}

/** The day's numbers in one row, like the head of a ledger. */
export const Figures: React.FC<{ items: Figure[] }> = ({ items }) => (
  <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-slate-200 bg-slate-200 dark:border-slate-800 dark:bg-slate-800 md:grid-cols-3 2xl:grid-cols-6">
    {items.map(({ label, value, note }) => (
      <div key={label} className="flex flex-col bg-white px-4 py-3.5 dark:bg-slate-900">
        <dt className="text-sm font-medium text-slate-600 dark:text-slate-300">{label}</dt>
        <dd className="mt-0.5 text-2xl font-bold leading-tight tabular-nums">{typeof value === 'string' || typeof value === 'number' ? <Odometer>{String(value)}</Odometer> : value}</dd>
        {note && <dd className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">{note}</dd>}
      </div>
    ))}
  </dl>
);
