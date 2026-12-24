import React from 'react';
import { StockStatus } from '../../types';
import { useTranslation } from 'react-i18next';

interface StockBadgeProps {
  status: StockStatus;
  size?: 'sm' | 'default';
  className?: string;
}

export const StockBadge: React.FC<StockBadgeProps> = ({
  status,
  size = 'default',
  className = '',
}) => {
  const { t } = useTranslation();

  const config = {
    OUT: {
      dot: 'bg-red-600',
      label: t('stock.OUT'),
      bg: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950 dark:text-red-300 dark:border-red-900',
    },
    LOW: {
      dot: 'bg-amber-400',
      label: t('stock.LOW'),
      bg: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950 dark:text-amber-300 dark:border-amber-900',
    },
    SUFFICIENT: {
      dot: 'bg-green-600',
      label: t('stock.SUFFICIENT'),
      bg: 'bg-green-50 text-green-800 border-green-200 dark:bg-green-950 dark:text-green-300 dark:border-green-900',
    },
  }[status];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-semibold ${
        size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-3 py-1 text-xs sm:text-sm'
      } ${config.bg} ${className}`}
    >
      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${config.dot}`} />
      <span>{config.label}</span>
    </span>
  );
};
