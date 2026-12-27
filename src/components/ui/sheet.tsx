import * as React from 'react';
import { cn } from './button';
import { Modal } from './modal';

interface SheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
  side?: 'bottom' | 'right' | 'left';
}

const SIDES = {
  bottom:
    'mx-0 mb-0 mt-auto w-full max-w-none max-h-[88vh] rounded-t-3xl sheet-up ' +
    // A centred card once the screen is wide enough
    'md:m-auto md:max-w-xl md:rounded-3xl',
  right: 'my-0 ml-auto mr-0 h-full max-h-none w-full sm:max-w-md border-l border-slate-200 dark:border-slate-800 animate-in slide-in-from-right duration-200',
  // A menu fills the panel to its edges
  left: 'my-0 ml-0 mr-auto h-full max-h-none w-60 overflow-x-hidden sheet-left [&>div]:p-0 [&>div>button:last-child]:text-white [&>div>button:last-child]:hover:bg-white/10',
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
      className={cn('text-lg font-bold text-slate-900 dark:text-white', className)}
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
