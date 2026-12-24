import React from 'react';
import { IndianRupee } from 'lucide-react';
import { formatPaiseToRupees } from '../../lib/format';
import { Order } from '../../types';

/** How to pay for an order. There is no online payment yet: the buyer pays by UPI and the team records it. */
export const PaymentDue: React.FC<{ order: Order }> = ({ order }) => {
  if (order.status === 'CANCELLED') return null;
  const paid = order.payment_status === 'SUCCESS';
  return (
    <div className={`p-4 rounded-2xl border text-sm flex items-start gap-3 ${
      paid
        ? 'bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-200'
        : 'bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-200'
    }`}>
      <IndianRupee className="h-5 w-5 shrink-0" />
      {paid ? (
        <p className="font-bold">Payment of {formatPaiseToRupees(order.total)} received</p>
      ) : (
        <div className="space-y-1">
          <p className="font-bold">Payment pending: {formatPaiseToRupees(order.total)}</p>
          {order.payment_upi_id ? (
            <p>
              Pay to UPI ID <strong className="font-mono break-all select-all">{order.payment_upi_id}</strong> and write{' '}
              <strong className="font-mono">{order.id.slice(0, 8)}</strong> in the note. We confirm your order after checking it.
            </p>
          ) : (
            <p>Our team will contact you with the payment details.</p>
          )}
        </div>
      )}
    </div>
  );
};
