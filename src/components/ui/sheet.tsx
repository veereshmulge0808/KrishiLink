import * as React from 'react';
import { cn } from './button';
import { Modal } from './modal';

interface SheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
  side?: 'bottom' | 'right';
}

const SIDES = {
  bottom:
    'mx-0 mb-0 mt-auto w-full max-w-none max-h-[88vh] rounded-t-3xl border-t border-slate-200 dark:border-slate-800 animate-in slide-in-from-bottom duration-200 ' +
    // A centred card once the screen is wide enough
    'md:m-auto md:max-w-xl md:rounded-3xl md:border',
  right: 'my-0 ml-auto mr-0 h-full max-h-none w-full sm:max-w-md border-l border-slate-200 dark:border-slate-800 animate-in slide-in-from-right duration-200',
};

export function Sheet({ open, onOpenChange, children, side = 'bottom' }: SheetProps) {
  if (!open) return null;
  return <Modal onClose={() => onOpenChange(false)} className={SIDES[side]}>{children}</Modal>;
}

export function SheetHeader({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('flex flex-col space-y-1.5 text-left mb-4', className)}
      {...props}
    />
  );
}

export function SheetTitle({
  className,
  ...props
}: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3
      className={cn('text-lg font-bold tracking-tight text-slate-900 dark:text-white', className)}
      {...props}
    />
  );
}

export function SheetDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      className={cn('text-sm text-slate-500 dark:text-slate-400', className)}
      {...props}
    />
  );
}
