import React from 'react';
import { Button } from '../ui/button';

/** An empty crate lands, and all that comes after it is one leaf. */
const EmptyCrate: React.FC = () => (
  <svg viewBox="0 -44 172 126" aria-hidden="true" className="empty-crate mb-4 w-32 overflow-visible">
    <ellipse cx="86" cy="77" rx="78" ry="5" fill="#0b0905" opacity=".14" />
    <g className="crate"><path d="M4 12L20-2h132l16 14z" fill="#101f6b" /><use href="#crate-front" width="172" height="78" /></g>
    <g className="leaf"><path d="M92 9c4-13 18-19 33-15-4 13-18 20-33 15z" fill="#3f9b3a" /><path d="M89 11C99 5 108 1 118-3" stroke="#cfeeb2" strokeWidth="2.200" strokeLinecap="round" fill="none" /></g>
  </svg>
);

interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: React.ReactNode;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  title,
  description,
  icon,
  actionLabel,
  onAction,
  className = '',
}) => {
  return (
    <div
      className={`flex flex-col items-center justify-center p-8 text-center rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 ${className}`}
    >
      {icon ? (
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500 mb-4">
          {icon}
        </div>
      ) : <EmptyCrate />}
      <h3 className="text-lg font-bold text-slate-900 dark:text-white">{title}</h3>
      {description && (
        <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-sm">
          {description}
        </p>
      )}
      {actionLabel && onAction && (
        <div className="mt-5">
          <Button onClick={onAction} className="font-bold">
            {actionLabel}
          </Button>
        </div>
      )}
    </div>
  );
};
