import React from 'react';

interface SlipProps {
  title?: React.ReactNode;
  rows?: { label: React.ReactNode; value: React.ReactNode; strong?: boolean }[];
  children?: React.ReactNode;
  /** Prints itself out of the slot when it appears */
  print?: boolean;
  className?: string;
}

/** The yellow slip a weighing machine prints: totals, statements and confirmations. */
export const Slip: React.FC<SlipProps> = ({ title, rows = [], children, print = true, className = '' }) => (
  <div className={`slip-slot ${className}`}>
    <div className={`slip ${print ? 'slip-print' : ''}`}>
      {title && <h3 className="lettered mb-3 text-[1.75rem] leading-[1.1]">{title}</h3>}
      {rows.length > 0 && (
        <dl>
          {rows.map(({ label, value, strong }, i) => (
            <div key={i} className={`flex justify-between gap-3 border-t border-dashed border-slate-500 py-1.5 ${strong ? 'text-lg font-bold' : ''}`}>
              <dt>{label}</dt>
              <dd className="text-right font-bold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {children}
    </div>
  </div>
);
