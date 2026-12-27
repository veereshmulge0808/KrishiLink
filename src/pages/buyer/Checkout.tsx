import React, { useState } from 'react';
import { flushSync } from 'react-dom';
import { Navigate, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSay } from '../../i18n/say';
import { Notice } from '../../components/common/Notice';
import { PaymentDue } from '../../components/common/PaymentDue';
import { Slip } from '../../components/scale/Slip';
import { Button } from '../../components/ui/button';
import { useCreateOrder } from '../../features/orders/hooks';
import { useCart } from '../../features/orders/useCart';
import { feeSum } from '../../lib/fees';
import { formatDate, formatPaiseToRupees, getIstDateString } from '../../lib/format';
import { lineTotals, slotLabel, unitPrice } from '../../lib/orderText';
import { useCartStore } from '../../stores/cartStore';
import { Order } from '../../types';

export const Checkout: React.FC = () => {
  const navigate = useNavigate();
  const { deliverySlot, clearCart } = useCartStore();
  const { lines, kg, produce, delivery, total, ready, address, isLoading } = useCart();
  const createOrder = useCreateOrder();
  const { t, i18n } = useTranslation();
  const isKn = i18n.language === 'kn';
  const say = useSay();
  const [order, setOrder] = useState<Order | null>(null);
  const [key] = useState(() => `${Date.now()}-${Math.random().toString(36).slice(2)}`);

  if (order) {
    return (
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start lg:gap-8">
        <Slip title={isKn ? 'ಆರ್ಡರ್ ಕಳುಹಿಸಲಾಗಿದೆ' : 'Order sent'}>
          <p className="mb-3">
            {formatDate(order.delivery_date)}, {slotLabel(order.slot)}.{' '}
            {order.status === 'PLACED' && (isKn ? 'ಇಂದು ಸಂಜೆ ಕೊನೆಯ ತೂಕ ಖಚಿತಪಡಿಸುತ್ತೇವೆ.' : 'We check the harvest and confirm the final weights this evening.')}
          </p>
          <ul>
            {order.items.map((item) => {
              const line = lineTotals(item, order.status);
              return (
                <li key={item.crop_id} className="flex justify-between gap-3 border-t border-dashed border-slate-500 py-1.5">
                  <span>
                    <span className="block font-bold">{(isKn ? item.crop?.name_kn : item.crop?.name_en) ?? item.crop_name}</span>
                    {line.kg} kg × {formatPaiseToRupees(line.price)}
                    {item.note === 'PARTIAL' && ` (${say('you asked for {kg} kg', { kg: item.qty_kg })})`}
                  </span>
                  <span className="font-bold tabular-nums">{formatPaiseToRupees(line.total)}</span>
                </li>
              );
            })}
          </ul>
          {order.delivery_fee !== undefined && (
            <p className="flex justify-between gap-3 border-t border-dashed border-slate-500 py-1.5">
              <span>
                <span className="block font-bold">{isKn ? 'ಸೇವೆ ಮತ್ತು ಡೆಲಿವರಿ' : 'Service and delivery'}</span>
                {feeSum(order.items.reduce((sum, item) => sum + lineTotals(item, order.status).kg, 0), order.delivery_fee)}
              </span>
              <span className="font-bold tabular-nums">{formatPaiseToRupees(order.delivery_fee)}</span>
            </p>
          )}
          <p className="flex justify-between border-t-2 border-ink pt-2 text-xl font-bold"><span>{say('Total')}</span><span className="tabular-nums">{formatPaiseToRupees(order.total)}</span></p>
        </Slip>

        <div className="space-y-5">
          <PaymentDue order={order} />
          <div className="grid gap-2 sm:grid-cols-2">
            <Button variant="outline" size="lg" onClick={() => navigate('/buyer')}>{isKn ? 'ಇನ್ನೊಂದು ಆರ್ಡರ್' : 'Order more'}</Button>
            <Button size="lg" onClick={() => navigate(`/buyer/orders/${order.id}`)}>{isKn ? 'ಈ ಆರ್ಡರ್ ನೋಡಿ' : 'View this order'}</Button>
          </div>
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
        key,
      },
      {
        onSuccess: (created) => {
          flushSync(() => setOrder(created)); // show the confirmation first: an empty basket sends the page back to the cart
          clearCart();
        },
      },
    );

  return (
    <div className="flex flex-col gap-4">
      <button type="button" onClick={() => navigate('/buyer/cart')} className="self-start min-h-[44px] flex items-center gap-1.5 text-sm font-bold text-slate-600 dark:text-slate-300">
        <ArrowLeft className="h-4 w-4" />
        {isKn ? 'ಬುಟ್ಟಿಗೆ ಹಿಂತಿರುಗಿ' : 'Back to basket'}
      </button>
      <h2 className="text-xl sm:text-2xl font-black">{isKn ? 'ಆರ್ಡರ್ ಪರಿಶೀಲಿಸಿ' : 'Check your order'}</h2>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start lg:gap-8">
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
          <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-700"><dt>{isKn ? 'ತರಕಾರಿ' : 'Produce'} ({kg} kg)</dt><dd className="font-bold">{formatPaiseToRupees(produce)}</dd></div>
          <div className="flex justify-between gap-3">
            <dt>{isKn ? 'ಸೇವೆ ಮತ್ತು ಡೆಲಿವರಿ' : 'Service and delivery'} <span className="text-slate-500">{ready && feeSum(kg, delivery)}</span></dt>
            <dd className="font-bold">{ready ? formatPaiseToRupees(delivery) : '…'}</dd>
          </div>
          <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-700 text-base font-black">
            <dt>{isKn ? 'ಒಟ್ಟು' : 'Total'}</dt><dd>{ready ? formatPaiseToRupees(total) : '…'}</dd>
          </div>
        </dl>
        <div className="flex flex-col gap-4">
          <dl className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm space-y-3">
            <div><dt className="text-slate-500">{isKn ? 'ತಲುಪಿಸುವ ಸ್ಥಳ' : 'Deliver to'}</dt><dd className="font-bold">{address}</dd></div>
            <div><dt className="text-slate-500">{isKn ? 'ಸಮಯ' : 'Time'}</dt><dd className="font-bold">{isKn ? 'ಮುಂದಿನ ಡೆಲಿವರಿ ದಿನ' : 'Next delivery day'}, {slotLabel(deliverySlot)}</dd></div>
          </dl>
          <Notice tone="info">
            {isKn
              ? 'ಆರ್ಡರ್ ಮಾಡಿದಾಗ ಕೆಜಿ ಬೆಲೆ ನಿಗದಿಯಾಗುತ್ತದೆ. ನಂತರ ಯುಪಿಐ ಮೂಲಕ ಪಾವತಿಸಿ. ಬೆಳೆ ಕಡಿಮೆ ಬಂದರೆ, ನಾವು ಖಚಿತಪಡಿಸಿದ ತೂಕಕ್ಕೆ ಮಾತ್ರ ಪಾವತಿಸುತ್ತೀರಿ.'
              : 'The price per kg is fixed when you place the order. You pay by UPI after that. If part of the harvest is short, you pay only for the weight we confirm.'}
          </Notice>
          {createOrder.error && <Notice tone="error">{createOrder.error.message}</Notice>}

          <Button onClick={placeOrder} disabled={createOrder.isPending || isLoading || !ready} size="xl" className="w-full font-black">
            {createOrder.isPending ? (isKn ? 'ಕಳುಹಿಸಲಾಗುತ್ತಿದೆ…' : 'Placing your order…') : t('buyer.placeOrder')}
          </Button>
        </div>
      </div>
    </div>
  );
};
