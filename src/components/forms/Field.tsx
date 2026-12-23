import React from 'react';

export const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-white';

interface FieldProps {
  label: string;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}

/** A label with its input. */
export const Field: React.FC<FieldProps> = ({ label, hint, className = '', children }) => (
  <label className={`block ${className}`}>
    <span className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">{label}</span>
    {children}
    {hint && <span className="block text-xs text-slate-500 mt-1">{hint}</span>}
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
