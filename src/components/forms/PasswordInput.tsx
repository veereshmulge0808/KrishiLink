import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useSay } from '../../i18n/say';
import { inputClass } from './Field';

export const MIN_PASSWORD = 8;
/** Admin and hub staff. The server checks it too. */
export const MIN_STAFF_PASSWORD = 12;

interface PasswordInputProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Give this when a new password is chosen */
  minLength?: number;
}

export const PasswordInput: React.FC<PasswordInputProps> = ({ label, value, onChange, minLength }) => {
  const say = useSay();
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input
        type={visible ? 'text' : 'password'}
        required
        minLength={minLength}
        autoComplete={minLength ? 'new-password' : 'current-password'}
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={`${inputClass} pr-12`}
      />
      <button
        type="button"
        onClick={() => setVisible(!visible)}
        aria-label={visible ? say('Hide password') : say('Show password')}
        className="absolute inset-y-0 right-0 px-3 text-slate-500"
      >
        {visible ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
      </button>
    </div>
  );
};
