import * as React from 'react';
import { X } from 'lucide-react';
import { useSay } from '../../i18n/say';
import { cn } from './button';

interface ModalProps {
  onClose: () => void;
  /** Position and size of the panel */
  className?: string;
  children: React.ReactNode;
}

/**
 * The browser's own modal dialog. It keeps keyboard focus inside, closes with Escape
 * and stays above the rest of the page, maps included.
 */
export function Modal({ onClose, className, children }: ModalProps) {
  const say = useSay();
  const ref = React.useRef<HTMLDialogElement>(null);

  React.useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      dialog.close();
      document.body.style.overflow = '';
    };
  }, []);

  return (
    <dialog
      ref={ref}
      onCancel={(event) => {
        event.preventDefault(); // the parent decides whether it is open
        onClose();
      }}
      onMouseDown={(event) => event.target === ref.current && onClose()}
      className={cn(
        'overflow-y-auto bg-white p-0 text-slate-900 backdrop:bg-ink/70 dark:bg-slate-900 dark:text-white',
        className
      )}
    >
      <div className="relative flex min-h-full flex-col p-5 sm:p-6">
        {children}
        <button
          type="button"
          onClick={onClose}
          aria-label={say('Close')}
          className="absolute right-2 top-2 z-10 flex h-11 w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-ink dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <X className="h-5 w-5" />
        </button>
      </div>
    </dialog>
  );
}
