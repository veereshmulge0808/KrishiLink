import React, { useState } from 'react';
import { flushSync } from 'react-dom';
import { Navigate, useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Notice } from '../../components/common/Notice';
import { PaymentDue } from '../../components/common/PaymentDue';
import { Button } from '../../components/ui/button';
import { useCreateOrder } from '../../features/orders/hooks';
import { useCart } from '../../features/orders/useCart';
import { formatDate, formatPaiseToRupees, getIstDateString } from '../../lib/format';
import { lineTotals, slotLabel, unitPrice } from '../../lib/orderText';
import { useCartStore } from '../../stores/cartStore';
import { Order } from '../../types';

export const Checkout: React.FC = () => {
  const navigate = useNavigate();
  const { deliverySlot, clearCart } = useCartStore();
  const { lines, kg, produce, delivery, total, address, isLoading } = useCart();
  const createOrder = useCreateOrder();
  const { t, i18n } = useTranslation();
  const isKn = i18n.language === 'kn';
  const [order, setOrder] = useState<Order | null>(null);

  if (order) {
    return (
      <div className="p-4 sm:p-6 max-w-2xl mx-auto space-y-5">
        <div className="text-center">
          <CheckCircle2 className="h-16 w-16 text-emerald-600 mx-auto" />
          <h2 className="text-2xl font-black mt-3">Order sent</h2>
          <p className="text-sm text-slate-500 mt-1">
            {formatDate(order.delivery_date)}, {slotLabel(order.slot)}.{' '}
            {order.status === 'PLACED' && 'We check the harvest and confirm the final weights this evening.'}
          </p>
        </div>

        <PaymentDue order={order} />

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm">
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {order.items.map((item) => {
              const line = lineTotals(item, order.status);
              return (
                <li key={item.crop_id} className="py-2.5 flex justify-between gap-3">
                  <span>
                    <span className="font-bold block">{item.crop?.name_en ?? item.crop_name}</span>
                    <span className="text-slate-500">
                      {line.kg} kg × {formatPaiseToRupees(line.price)}
                      {item.note === 'PARTIAL' && ` · you asked for ${item.qty_kg} kg`}
                    </span>
                  </span>
                  <span className="font-bold">{formatPaiseToRupees(line.total)}</span>
                </li>
              );
            })}
          </ul>
          <div className="pt-3 border-t border-slate-200 dark:border-slate-700 space-y-1">
            {order.delivery_fee !== undefined && (
              <p className="flex justify-between"><span>Delivery</span><span className="font-bold">{formatPaiseToRupees(order.delivery_fee)}</span></p>
            )}
            <p className="flex justify-between text-base font-black"><span>Total</span><span>{formatPaiseToRupees(order.total)}</span></p>
          </div>
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <Button variant="outline" size="lg" onClick={() => navigate('/buyer')}>Order more</Button>
          <Button size="lg" onClick={() => navigate(`/buyer/orders/${order.id}`)}>View this order</Button>
        </div>
      </div>
    );
  }

  if (lines.length === 0 || (!isLoading && !address)) return <Navigate to="/buyer/cart" replace />;

  const placeOrder = () =>
    createOrder.mutate(
      {
        // The server picks the day from its own clock and cut-off time
        delivery_date: getIstDateString(1),
        slot: deliverySlot,
        payment_mode: 'PREPAID',
        items: lines.map(({ crop, qty_kg }) => ({ crop_id: crop.id, qty_kg })),
        address,
      },
      {
        onSuccess: (created) => {
          flushSync(() => setOrder(created)); // show the confirmation first: an empty basket sends the page back to the cart
          clearCart();
        },
      },
    );

  return (
    <div className="p-4 sm:p-6 max-w-2xl mx-auto flex flex-col gap-4">
      <button type="button" onClick={() => navigate('/buyer/cart')} className="self-start min-h-[44px] flex items-center gap-1.5 text-sm font-bold text-slate-600 dark:text-slate-300">
        <ArrowLeft className="h-4 w-4" />
        Back to basket
      </button>
      <h2 className="text-xl sm:text-2xl font-black">Check your order</h2>

      <dl className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm space-y-3">
        <div><dt className="text-slate-500">Deliver to</dt><dd className="font-bold">{address}</dd></div>
        <div><dt className="text-slate-500">Time</dt><dd className="font-bold">Next delivery day, {slotLabel(deliverySlot)}</dd></div>
      </dl>

      <dl className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm space-y-2">
        {lines.map((line) => (
          <div key={line.crop.id} className="flex justify-between gap-3">
            <dt>
              <span className="font-bold">{isKn ? line.crop.name_kn : line.crop.name_en}</span>{' '}
              <span className="text-slate-500">{line.qty_kg} kg × {formatPaiseToRupees(unitPrice(line.crop))}</span>
            </dt>
            <dd className="font-bold">{formatPaiseToRupees(line.total)}</dd>
          </div>
        ))}
        <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-700"><dt>Produce ({kg} kg)</dt><dd className="font-bold">{formatPaiseToRupees(produce)}</dd></div>
        <div className="flex justify-between"><dt>Delivery</dt><dd className="font-bold">{formatPaiseToRupees(delivery)}</dd></div>
        <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-700 text-base font-black">
          <dt>Total</dt><dd>{formatPaiseToRupees(total)}</dd>
        </div>
      </dl>

      <Notice tone="info">
        The price per kg is fixed when you place the order. You pay by UPI after that. If part of the harvest is short, you pay only for the weight we confirm.
      </Notice>
      {createOrder.error && <Notice tone="error">{createOrder.error.message}</Notice>}

      <Button onClick={placeOrder} disabled={createOrder.isPending || isLoading} size="xl" className="w-full font-black">
        {createOrder.isPending ? 'Placing your order…' : t('buyer.placeOrder')}
      </Button>
    </div>
  );
};
