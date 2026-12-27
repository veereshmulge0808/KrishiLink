import React from 'react';
import { IndianRupee } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSay } from '../../i18n/say';
import { formatPaiseToRupees } from '../../lib/format';
import { Order } from '../../types';

/** How to pay for an order. There is no online payment yet: the buyer pays by UPI and the team records it. */
export const PaymentDue: React.FC<{ order: Order }> = ({ order }) => {
  const { t } = useTranslation();
  const say = useSay();
  const refund = order.refund ? formatPaiseToRupees(order.refund) : '';
  if (!refund && (order.status === 'CANCELLED' || !order.total)) return null;
  const paid = order.payment_status === 'SUCCESS';
  return (
    <div className={`p-4 rounded-2xl border text-sm flex items-start gap-3 ${
      paid
        ? 'bg-green-50 border-green-200 text-green-900 dark:bg-green-950/40 dark:border-green-800 dark:text-green-200'
        : 'bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-200'
    }`}>
      <IndianRupee className="h-5 w-5 shrink-0" />
      {refund ? (
        <div className="space-y-1">
          <p className="font-bold">{t(order.refund_sent ? 'buyer.refundSent' : 'buyer.refundDue', { amount: refund })}</p>
          <p>{t(order.status === 'CANCELLED' ? 'buyer.refundCancelled' : 'buyer.refundReturned')}</p>
          {order.refund_sent && order.refund_reference && <p>{t('buyer.refundReference')}: <span className="font-mono break-all">{order.refund_reference}</span></p>}
        </div>
      ) : paid ? (
        <p className="font-bold">{say('Payment of {amount} received', { amount: formatPaiseToRupees(order.total) })}</p>
      ) : (
        <div className="space-y-1">
          <p className="font-bold">{say('Payment pending: {amount}', { amount: formatPaiseToRupees(order.total) })}</p>
          {order.payment_upi_id ? (
            <p>
              {say('Pay to UPI ID')} <strong className="font-mono break-all select-all">{order.payment_upi_id}</strong>.{' '}
              {say('Write this in the note:')} <strong className="font-mono select-all">{order.id.slice(0, 8)}</strong>.{' '}
              {say('We confirm your order after checking it.')}
            </p>
          ) : (
            <p>{say('Our team will contact you with the payment details.')}</p>
          )}
        </div>
      )}
    </div>
  );
};
