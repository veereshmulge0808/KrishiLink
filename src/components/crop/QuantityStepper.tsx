import React, { useState } from 'react';
import { Minus, Plus } from 'lucide-react';

interface QuantityStepperProps {
  value: number;
  min?: number;
  step?: number;
  unit?: string;
  onChange: (value: number) => void;
  className?: string;
  size?: 'default' | 'sm' | 'lg';
}

export const QuantityStepper: React.FC<QuantityStepperProps> = ({
  value,
  min = 5,
  step = 5,
  unit = 'kg',
  onChange,
  className = '',
  size = 'default',
}) => {
  const [draft, setDraft] = useState<string | null>(null); // what is being typed, saved when the field is left
  const commit = () => {
    if (draft) onChange(Math.max(min, Math.round(Number(draft) * 10) / 10 || min));
    setDraft(null);
  };

  const handleDecrement = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (value <= min) {
      onChange(0); // Removing from cart if reduced below min
    } else {
      onChange(Math.max(min, value - step));
    }
  };

  const handleIncrement = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (value === 0) {
      onChange(min);
    } else {
      onChange(value + step);
    }
  };

  if (value === 0) {
    return (
      <button
        onClick={handleIncrement}
        className={`w-full py-2 px-4 rounded-xl bg-primary text-white font-bold text-sm hover:bg-primary-700 active:scale-95 transition-all shadow-sm flex items-center justify-center gap-1.5 min-h-[44px] ${className}`}
      >
        <Plus className="h-4 w-4" />
        <span>ADD</span>
      </button>
    );
  }

  return (
    <div
      className={`inline-flex items-center justify-between border-2 border-primary bg-primary-50 dark:bg-emerald-950/40 rounded-xl overflow-hidden p-0.5 w-full min-h-[44px] ${className}`}
    >
      <button
        onClick={handleDecrement}
        className="p-2 text-primary hover:bg-primary hover:text-white rounded-lg transition-colors flex items-center justify-center min-w-[36px] min-h-[36px]"
        aria-label="Decrease quantity"
      >
        <Minus className="h-4 w-4" />
      </button>

      <label className="flex min-w-0 items-center justify-center gap-0.5 font-bold text-sm sm:text-base text-primary-700 dark:text-primary-300" onClick={(event) => event.stopPropagation()}>
        <input
          type="number"
          inputMode="decimal"
          min={min}
          aria-label={`Quantity in ${unit}`}
          value={draft ?? value}
          onChange={(event) => setDraft(event.target.value)}
          onFocus={(event) => event.target.select()}
          onBlur={commit}
          onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
          className="w-12 bg-transparent text-right outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
        />
        <span className="text-xs font-medium">{unit}</span>
      </label>

      <button
        onClick={handleIncrement}
        className="p-2 text-primary hover:bg-primary hover:text-white rounded-lg transition-colors flex items-center justify-center min-w-[36px] min-h-[36px]"
        aria-label="Increase quantity"
      >
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
};
