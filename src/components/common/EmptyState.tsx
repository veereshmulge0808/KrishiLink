import React from 'react';
import { Button } from '../ui/button';

/** An empty crate lands, then one leaf swings down into it. The leaf is between the walls, so it shows through the openings. */
const EmptyCrate: React.FC = () => (
  <svg viewBox="0 -44 172 126" aria-hidden="true" className="empty-crate mb-4 w-32 overflow-visible">
    <ellipse cx="86" cy="77" rx="78" ry="5" fill="#0b0905" opacity=".14" />
    <g className="crate">
      <path d="M4 12L20-2h132l16 14-8 62H12z" fill="#101f6b" />
      <g transform="translate(-21 57)">
        <g className="leaf-fall"><g className="leaf-swing"><g transform="rotate(25 107 1)">
          <path d="M92 9c4-13 18-19 33-15-4 13-18 20-33 15z" fill="#3f9b3a" />
          <path d="M89 11C99 5 108 1 118-3" stroke="#cfeeb2" strokeWidth="2.200" strokeLinecap="round" fill="none" />
        </g></g></g>
      </g>
      {/* It is darker down in the crate */}
      <path d="M9 21h154l-6 53H15z" fill="#101f6b" opacity=".3" />
      <path fillRule="evenodd" fill="#1d3bb8" d="M2 14h168l-7 62H9zM18 30l2 12h34V30zM68 30v12h36V30zM118 30v12h34l2-12zM22 52l2 12h31V52zM68 52v12h36V52zM118 52v12h30l2-12z" />
      <path d="M0 8h172v13H0z" fill="#4766ea" />
    </g>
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
      className={`empty-state flex flex-col items-center justify-center p-8 text-center rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 ${className}`}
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
