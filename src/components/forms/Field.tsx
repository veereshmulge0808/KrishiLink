import React from 'react';

export const inputClass =
  'min-h-[44px] w-full rounded-lg border border-slate-400 bg-white px-3 py-2 font-medium text-ink disabled:opacity-60 dark:border-slate-600 dark:bg-slate-800 dark:text-white';

interface FieldProps {
  label: string;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}

/** A label with its input. */
export const Field: React.FC<FieldProps> = ({ label, hint, className = '', children }) => (
  <label className={`block ${className}`}>
    <span className="mb-1 block text-[.9375rem] font-medium">{label}</span>
    {children}
    {hint && <span className="mt-1 block text-sm text-slate-600 dark:text-slate-300">{hint}</span>}
  </label>
);

interface TextFieldProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> {
  label: string;
  hint?: string;
  value: string | number;
  onChange: (value: string) => void;
}

export const TextField: React.FC<TextFieldProps> = ({ label, hint, value, onChange, className, ...input }) => (
  <Field label={label} hint={hint} className={className}>
    <input {...input} value={value} onChange={(event) => onChange(event.target.value)} className={inputClass} />
  </Field>
);
