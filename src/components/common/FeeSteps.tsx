import React from 'react';
import { formatPaiseToRupees } from '../../lib/format';
import { FeeStep, stepFor } from '../../lib/fees';

interface FeeStepsProps {
  steps: FeeStep[];
  /** The weight of the order, to mark the step it is on. Nothing is marked for an empty basket */
  kg: number;
  isKn: boolean;
  /** Makes the steps buttons */
  onPick?: (step: FeeStep) => void;
  className?: string;
}

/** The fee per kilogram by the size of the order. The yellow one is yours. */
export const FeeSteps: React.FC<FeeStepsProps> = ({ steps, kg, isKn, onPick, className = '' }) => {
  const mine = kg > 0 ? stepFor(steps, kg) : undefined;
  return (
    <ol className={`grid grid-cols-3 overflow-hidden rounded-lg border-2 border-ink bg-white text-ink dark:border-slate-600 dark:bg-slate-900 dark:text-white ${className}`}>
      {steps.map((step, i) => {
        const words = (
          <>
            <span className="block text-xl font-bold leading-tight tabular-nums">{formatPaiseToRupees(step.per_kg)}<span className="text-sm font-medium">/kg</span></span>
            <span className="block text-sm leading-tight">
              {i === 0
                ? isKn ? `${steps[1]?.from_kg} kg ಒಳಗೆ` : `under ${steps[1]?.from_kg} kg`
                : isKn ? `${step.from_kg} kg ಯಿಂದ` : `from ${step.from_kg} kg`}
            </span>
          </>
        );
        const look = `block h-full w-full px-2.5 py-2 text-left transition-colors duration-300 sm:px-3.5 ${step === mine ? 'bg-sign-400 text-ink' : ''}`;
        return (
          <li key={step.from_kg} aria-current={step === mine && !onPick ? 'true' : undefined} className="border-l-2 border-ink first:border-l-0 dark:border-slate-600">
            {onPick
              ? <button type="button" aria-pressed={step === mine} onClick={() => onPick(step)} className={`${look} min-h-[56px] ${step === mine ? '' : 'hover:bg-sign-100'}`}>{words}</button>
              : <span className={look}>{words}</span>}
          </li>
        );
      })}
    </ol>
  );
};
