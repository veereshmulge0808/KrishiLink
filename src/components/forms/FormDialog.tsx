import React from 'react';
import { useSay } from '../../i18n/say';
import { Notice } from '../common/Notice';
import { Button } from '../ui/button';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';

interface FormDialogProps {
  title: string;
  description?: string;
  submitLabel: string;
  /** The running or failed save, as returned by useMutation */
  save: { isPending: boolean; error: Error | null };
  disabled?: boolean;
  onSubmit: () => void;
  onClose: () => void;
  extraAction?: React.ReactNode;
  children: React.ReactNode;
}

/** A form in a dialog, with its error message and buttons. Show it only while it is needed. */
export const FormDialog: React.FC<FormDialogProps> = ({ title, description, submitLabel, save, disabled, onSubmit, onClose, extraAction, children }) => {
  const say = useSay();
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <form onSubmit={(event) => { event.preventDefault(); onSubmit(); }}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <div className="space-y-3 mt-4">{children}</div>
        {save.error && <Notice tone="error" className="mt-3">{save.error.message}</Notice>}
        <DialogFooter className="mt-5">
          {extraAction && <div className="sm:mr-auto">{extraAction}</div>}
          <Button type="button" variant="outline" onClick={onClose}>{say('Back')}</Button>
          <Button type="submit" disabled={disabled || save.isPending}>{save.isPending ? say('Saving…') : submitLabel}</Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
};
