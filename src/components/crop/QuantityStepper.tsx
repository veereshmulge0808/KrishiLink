import React, { useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSay } from '../../i18n/say';

interface QuantityStepperProps {
  value: number;
  min?: number;
  step?: number;
  unit?: string;
  onChange: (value: number) => void;
  className?: string;
}

export const QuantityStepper: React.FC<QuantityStepperProps> = ({
  value,
  min = 5,
  step = 5,
  unit = 'kg',
  onChange,
  className = '',
}) => {
  const say = useSay();
  const isKn = useTranslation().i18n.language === 'kn';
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
        className={`flex min-h-[44px] w-full items-center justify-center gap-1.5 board rounded-lg bg-primary px-3 font-semibold text-white hover:bg-primary-700 ${className}`}
      >
        <Plus className="h-4 w-4" />
        <span>{isKn ? 'ಸೇರಿಸಿ' : 'Add'}</span>
      </button>
    );
  }

  return (
    <div
      className={`inline-flex min-h-[44px] w-full items-center justify-between overflow-hidden rounded-lg border-2 border-primary bg-white dark:bg-slate-900 ${className}`}
    >
      <button
        onClick={handleDecrement}
        className="flex h-10 w-9 shrink-0 items-center justify-center text-primary hover:bg-primary hover:text-white dark:text-primary-300"
        aria-label={say('Decrease quantity')}
      >
        <Minus className="h-4 w-4" />
      </button>

      <label className="flex min-w-0 items-center justify-center gap-0.5 font-bold tabular-nums" onClick={(event) => event.stopPropagation()}>
        <input
          type="number"
          inputMode="decimal"
          min={min}
          aria-label={say('Quantity in {unit}', { unit })}
          value={draft ?? value}
          onChange={(event) => setDraft(event.target.value)}
          onFocus={(event) => event.target.select()}
          onBlur={commit}
          onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
          className="w-10 bg-transparent text-right outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
        />
        <span className="text-sm font-medium">{unit}</span>
      </label>

      <button
        onClick={handleIncrement}
        className="flex h-10 w-9 shrink-0 items-center justify-center text-primary hover:bg-primary hover:text-white dark:text-primary-300"
        aria-label={say('Increase quantity')}
      >
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
};
