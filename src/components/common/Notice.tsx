import React from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

const TONES = {
  success: { box: 'bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-950/50 dark:border-emerald-800 dark:text-emerald-200', Icon: CheckCircle2 },
  error: { box: 'bg-red-50 border-red-200 text-red-800 dark:bg-red-950/50 dark:border-red-800 dark:text-red-200', Icon: AlertTriangle },
  warning: { box: 'bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-950/50 dark:border-amber-800 dark:text-amber-200', Icon: AlertTriangle },
  info: { box: 'bg-blue-50 border-blue-200 text-blue-900 dark:bg-blue-950/50 dark:border-blue-800 dark:text-blue-200', Icon: Info },
};

interface NoticeProps {
  tone: keyof typeof TONES;
  children: React.ReactNode;
  onClose?: () => void;
  className?: string;
}

/** A message shown inside the page. */
export const Notice: React.FC<NoticeProps> = ({ tone, children, onClose, className = '' }) => {
  const { box, Icon } = TONES[tone];
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`p-3 rounded-2xl border text-sm font-semibold flex items-start gap-2.5 ${box} ${className}`}
    >
      <Icon className="h-4 w-4 shrink-0 mt-0.5" />
      <div className="flex-1 min-w-0">{children}</div>
      {onClose && (
        <button type="button" onClick={onClose} aria-label="Close" className="shrink-0 opacity-70 hover:opacity-100">
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
};
