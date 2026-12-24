import React from 'react';
import { Delete, RotateCcw } from 'lucide-react';
import { useSay } from '../../i18n/say';

interface KgInputProps {
  value: number;
  onChange: (val: number) => void;
  max?: number;
  className?: string;
}

export const KgInput: React.FC<KgInputProps> = ({
  value,
  onChange,
  max = 10000,
  className = '',
}) => {
  const say = useSay();
  const handleDigit = (digit: string) => {
    const nextVal = Number(`${value === 0 ? '' : value}${digit}`);
    if (nextVal <= max) onChange(nextVal);
  };

  const handleBackspace = () => {
    onChange(Number(value.toString().slice(0, -1)) || 0);
  };

  const handleClear = () => {
    onChange(0);
  };

  const handleAdd = (amount: number) => {
    onChange(Math.min(max, value + amount));
  };

  return (
    <div className={`flex flex-col items-center w-full max-w-sm mx-auto ${className}`}>
      <label className="mb-3 flex w-full items-baseline justify-center gap-2 rounded-xl border-2 border-ink bg-white py-2 text-ink">
        <input
          type="number"
          inputMode="decimal"
          min={0}
          max={max}
          step="0.1"
          value={value || ''}
          placeholder="0"
          aria-label={say('Weight in kg')}
          onChange={(event) => onChange(Math.min(max, Math.max(0, Number(event.target.value))))}
          className="w-36 bg-transparent text-right text-5xl font-bold tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
        />
        <span className="text-xl font-semibold">kg</span>
      </label>

      {/* Quick Add Chips */}
      <div className="flex items-center justify-center gap-2 mb-3 w-full">
        {[10, 25, 50, 100].map((amt) => (
          <button
            key={amt}
            type="button"
            onClick={() => handleAdd(amt)}
            className="min-h-[48px] flex-1 rounded-lg border border-slate-400 bg-white font-semibold hover:border-ink dark:border-slate-600 dark:bg-slate-800"
          >
            +{amt}
          </button>
        ))}
      </div>

      {/* Large 3x4 Touch Keypad */}
      <div className="grid grid-cols-3 gap-2 w-full">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
          <button
            key={digit}
            type="button"
            onClick={() => handleDigit(digit)}
            className="flex h-14 items-center justify-center rounded-lg bg-slate-200 text-2xl font-bold hover:bg-slate-300 active:bg-sign-400 dark:bg-slate-800 dark:hover:bg-slate-700"
          >
            {digit}
          </button>
        ))}

        <button
          type="button"
          onClick={handleClear}
          className="flex h-14 items-center justify-center rounded-lg border border-slate-400 hover:border-ink dark:border-slate-600"
          aria-label={say('Clear input')}
        >
          <RotateCcw className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={() => handleDigit('0')}
          className="flex h-14 items-center justify-center rounded-lg bg-slate-200 text-2xl font-bold hover:bg-slate-300 active:bg-sign-400 dark:bg-slate-800 dark:hover:bg-slate-700"
        >
          0
        </button>

        <button
          type="button"
          onClick={handleBackspace}
          className="flex h-14 items-center justify-center rounded-lg border border-slate-400 hover:border-ink dark:border-slate-600"
          aria-label={say('Backspace')}
        >
          <Delete className="h-6 w-6" />
        </button>
      </div>
    </div>
  );
};
