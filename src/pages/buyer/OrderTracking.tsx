import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Truck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { CallButton } from '../../components/call/CallButton';
import { ErrorState } from '../../components/common/ErrorState';
import { Notice } from '../../components/common/Notice';
import { PaymentDue } from '../../components/common/PaymentDue';
import { StatusBadge } from '../../components/common/StatusBadge';
import { EtaBadge } from '../../components/map/EtaBadge';
import { LiveMap } from '../../components/map/LiveMap';
import { Button } from '../../components/ui/button';
import { useCancelOrder, useDeliveryCode, useOrders } from '../../features/orders/hooks';
import { useOrderTracking } from '../../features/tracking/hooks';
import { formatDate, formatPaiseToRupees } from '../../lib/format';
import { lineTotals, orderStatusText, slotLabel } from '../../lib/orderText';
import { useChannel } from '../../lib/realtime/useChannel';
import { OrderStatus, Trip } from '../../types';

const STEPS: { label: string; reached: OrderStatus[] }[] = [
  { label: 'Order sent', reached: ['PLACED', 'CONFIRMED', 'ASSIGNED', 'OUT_FOR_DELIVERY', 'DELIVERED'] },
  { label: 'Confirmed', reached: ['CONFIRMED', 'ASSIGNED', 'OUT_FOR_DELIVERY', 'DELIVERED'] },
  { label: 'On the way', reached: ['OUT_FOR_DELIVERY', 'DELIVERED'] },
  { label: 'Delivered', reached: ['DELIVERED'] },
];

export const OrderTracking: React.FC = () => {
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const isKn = i18n.language === 'kn';

  const orders = useOrders();
  const { data: tracking, isLoading, error, refetch } = useOrderTracking(id);
  const code = useDeliveryCode();
  const cancel = useCancelOrder();
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [demo, setDemo] = useState<{ location: Trip['current_location']; eta?: number } | null>(null);

  useChannel(tracking?.trip_id ? `trip:${tracking.trip_id}` : null, (msg) => {
    if (msg.event === 'location' && msg.data?.location) setDemo({ location: msg.data.location, eta: msg.data.eta_minutes });
  });

  if (isLoading || orders.isLoading) return <div className="p-8 text-center text-slate-500">{t('common.loading')}</div>;
  const order = orders.data?.find((item) => item.id === id);
  if (!order || !tracking) {
    return (
      <div className="p-4 sm:p-6">
        <ErrorState title="Could not open this order" message={(error ?? orders.error)?.message ?? ''} onRetry={() => { void refetch(); void orders.refetch(); }} />
      </div>
    );
  }

  const status = tracking.status;
  const text = orderStatusText(status, isKn);
  const onTheWay = status === 'OUT_FOR_DELIVERY';
  const vehicle = onTheWay ? demo?.location ?? tracking.vehicle : null;
  const destination = tracking.destination ?? order.location;
  const eta = onTheWay ? demo?.eta ?? tracking.eta_minutes : null;
  const canCancel = status === 'PLACED' || status === 'CONFIRMED';
  const showCode = status !== 'DELIVERED' && status !== 'CANCELLED';
  const deliveryCode = code.data ?? tracking.delivery_otp ?? order.delivery_otp;
  const card = 'p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800';

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto flex flex-col gap-4">
      <button type="button" onClick={() => navigate('/buyer/orders')} className="self-start min-h-[44px] flex items-center gap-1.5 text-sm font-bold text-slate-600 dark:text-slate-300">
        <ArrowLeft className="h-4 w-4" />
        {t('buyer.ordersTitle')}
      </button>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-black">{formatDate(order.delivery_date)}, {slotLabel(order.slot)}</h2>
          <p className="text-sm text-slate-500">Order #{order.id.slice(0, 8)}</p>
        </div>
        <div className="flex items-center gap-2">
          {eta != null && <EtaBadge minutes={eta} />}
          <StatusBadge status={text.label} variant={text.tone} />
        </div>
      </div>

      {status !== 'CANCELLED' && (
        <ol className={`${card} grid grid-cols-4 gap-2`}>
          {STEPS.map(({ label, reached }) => {
            const done = reached.includes(status);
            return (
              <li key={label} className="flex flex-col items-center text-center gap-1.5">
                <span className={`h-8 w-8 rounded-full flex items-center justify-center ${done ? 'bg-emerald-600 text-white' : 'border-2 border-slate-300 dark:border-slate-700'}`}>
                  {done && <Check className="h-4 w-4" />}
                </span>
                <span className={`text-xs sm:text-sm ${done ? 'font-bold' : 'text-slate-500'}`}>{label}</span>
              </li>
            );
          })}
        </ol>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
        <div className="space-y-4">
          {onTheWay && (vehicle || destination) && (
            <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800">
              <LiveMap
                center={(vehicle || destination)!}
                zoom={13}
                vehicles={vehicle ? [{ id: 'delivery', name: tracking.driver?.name, location: vehicle, speed_kmh: vehicle.speed_kmh, eta_minutes: eta ?? undefined }] : []}
                stops={destination ? [{ id: 'destination', type: 'DELIVERY', name: 'Your address', location: destination, status: 'EN_ROUTE' }] : []}
                routePolyline={tracking.route_polyline ?? undefined}
                followVehicle
                className="h-72 sm:h-96 w-full"
              />
              {!vehicle && <p className="p-3 text-sm text-slate-500">The vehicle's position has not arrived yet.</p>}
            </div>
          )}

          <section className={card}>
            <h3 className="font-black mb-2">Produce</h3>
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {order.items.map((item) => {
                const line = lineTotals(item, status);
                return (
                  <li key={item.crop_id} className="py-2.5 flex justify-between gap-3">
                    <span>
                      <span className="font-bold block">{(isKn ? item.crop?.name_kn : item.crop?.name_en) ?? item.crop_name}</span>
                      <span className="text-slate-500">
                        {line.kg} kg × {formatPaiseToRupees(line.price)}
                        {line.kg !== item.qty_kg && ` · ordered ${item.qty_kg} kg`}
                        {item.rejected_kg ? ` · returned ${item.rejected_kg} kg` : ''}
                      </span>
                    </span>
                    <span className="font-bold">{formatPaiseToRupees(line.total)}</span>
                  </li>
                );
              })}
            </ul>
            <div className="pt-3 mt-1 border-t border-slate-200 dark:border-slate-700 text-sm space-y-1">
              {order.delivery_fee !== undefined && (
                <p className="flex justify-between"><span>Delivery</span><span className="font-bold">{formatPaiseToRupees(order.delivery_fee)}</span></p>
              )}
              <p className="flex justify-between text-base font-black"><span>Total</span><span>{formatPaiseToRupees(order.total)}</span></p>
            </div>
            <p className="text-sm text-slate-500 mt-3">Delivered to {order.address}</p>
          </section>
        </div>

        <div className="space-y-4">
          <PaymentDue order={order} />

          {tracking.driver && showCode && (
            <section className={`${card} space-y-3`}>
              <div className="flex items-center gap-3">
                <Truck className="h-6 w-6 text-emerald-600 shrink-0" />
                <div>
                  <p className="font-bold">{tracking.driver.name}</p>
                  <p className="text-sm text-slate-500">{tracking.driver.vehicle_no}</p>
                </div>
              </div>
              <CallButton name={tracking.driver.name} phone={tracking.driver.phone} label="Call driver" className="w-full" />
            </section>
          )}

          {showCode && (
            <section className={`${card} space-y-3 text-center`}>
              <h3 className="font-black">Delivery code</h3>
              {deliveryCode ? (
                <p className="text-4xl font-black tracking-[0.3em] font-mono">{deliveryCode}</p>
              ) : (
                <Button variant="outline" onClick={() => code.mutate(id)} disabled={code.isPending} className="w-full h-11">Show my code</Button>
              )}
              <p className="text-sm text-slate-500">Give this code to the driver only after you have checked and weighed the produce.</p>
              {code.error && <Notice tone="error">{code.error.message}</Notice>}
            </section>
          )}

          {canCancel && (
            <section className="space-y-2">
              {cancel.error && <Notice tone="error">{cancel.error.message}</Notice>}
              {confirmingCancel ? (
                <div className="flex gap-2">
                  <Button variant="outline" onClick={() => setConfirmingCancel(false)} className="flex-1 h-11">Keep order</Button>
                  <Button
                    variant="destructive"
                    disabled={cancel.isPending}
                    onClick={() => cancel.mutate(id, { onSuccess: () => { setConfirmingCancel(false); void refetch(); } })}
                    className="flex-1 h-11"
                  >
                    Yes, cancel it
                  </Button>
                </div>
              ) : (
                <button type="button" onClick={() => setConfirmingCancel(true)} className="w-full min-h-[44px] text-sm font-bold text-slate-500 hover:text-red-600 underline underline-offset-4">
                  Cancel this order
                </button>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
