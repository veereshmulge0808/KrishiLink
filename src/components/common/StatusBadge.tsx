import React from 'react';

interface StatusBadgeProps {
  status: string;
  variant?: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
  className?: string;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  variant = 'neutral',
  className = '',
}) => {
  const styles = {
    success: 'bg-green-50 text-green-800 border-green-200 dark:bg-green-950 dark:text-green-300',
    warning: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950 dark:text-amber-300',
    danger: 'bg-red-50 text-red-800 border-red-200 dark:bg-red-950 dark:text-red-300',
    info: 'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950 dark:text-blue-300',
    neutral: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300',
  }[variant];

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded whitespace-nowrap text-sm font-semibold border ${styles} ${className}`}
    >
      {status}
    </span>
  );
};
