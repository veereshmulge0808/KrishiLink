import React from 'react';
import { formatPaiseToRupees } from '../../lib/format';
import { unitPrice } from '../../lib/orderText';
import type { Crop } from '../../types';

/** The price per kg the buyer is charged. */
export const UnitPrice: React.FC<{ crop: Crop; className?: string }> = ({ crop, className = 'text-base sm:text-lg' }) => (
  <span className={`font-bold text-slate-900 dark:text-white ${className}`}>
    {formatPaiseToRupees(unitPrice(crop))}
    <span className="text-xs font-semibold text-slate-500">/{crop.unit}</span>
  </span>
);
