import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Truck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSay } from '../../i18n/say';
import { CallButton } from '../../components/call/CallButton';
import { ErrorState } from '../../components/common/ErrorState';
import { Notice } from '../../components/common/Notice';
import { PaymentDue } from '../../components/common/PaymentDue';
import { StatusBadge } from '../../components/common/StatusBadge';
import { LiveMap } from '../../components/map/LiveMap';
import { Odometer } from '../../components/common/Odometer';
import { TripScene } from '../../components/road/TripScene';
import { clockText, hourInKarnataka } from '../../components/road/sky';
import { Button } from '../../components/ui/button';
import { useCancelOrder, useDeliveryCode, useOrders } from '../../features/orders/hooks';
import { useOrderTracking, useTripRoad } from '../../features/tracking/hooks';
import { feeSum } from '../../lib/fees';
import { formatDate, formatPaiseToRupees } from '../../lib/format';
import { lineTotals, orderStatusText, slotLabel } from '../../lib/orderText';
import { useChannel } from '../../lib/realtime/useChannel';
import { OrderStatus, Trip } from '../../types';

const STEPS: { label: string; kn: string; reached: OrderStatus[] }[] = [
  { label: 'Order sent', kn: 'ಆರ್ಡರ್ ಕಳುಹಿಸಲಾಗಿದೆ', reached: ['PLACED', 'CONFIRMED', 'ASSIGNED', 'OUT_FOR_DELIVERY', 'DELIVERED'] },
  { label: 'Confirmed', kn: 'ಖಚಿತವಾಗಿದೆ', reached: ['CONFIRMED', 'ASSIGNED', 'OUT_FOR_DELIVERY', 'DELIVERED'] },
  { label: 'On the way', kn: 'ದಾರಿಯಲ್ಲಿದೆ', reached: ['OUT_FOR_DELIVERY', 'DELIVERED'] },
  { label: 'Delivered', kn: 'ತಲುಪಿದೆ', reached: ['DELIVERED'] },
];

export const OrderTracking: React.FC = () => {
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const isKn = i18n.language === 'kn';
  const say = useSay();

  const orders = useOrders();
  const { data: tracking, isLoading, error, refetch } = useOrderTracking(id);
  const code = useDeliveryCode();
  const cancel = useCancelOrder();
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const fills = useRef<number[]>([]); // when each reached step fills, in seconds after it was reached
  const [demo, setDemo] = useState<{ location: Trip['current_location']; eta?: number } | null>(null);

  useChannel(tracking?.trip_id ? `trip:${tracking.trip_id}` : null, (msg) => {
    if (msg.event === 'location' && msg.data?.location) setDemo({ location: msg.data.location, eta: msg.data.eta_minutes });
  });

  const vehicleNow = tracking?.status === 'OUT_FOR_DELIVERY' ? demo?.location ?? tracking.vehicle : null;
  const { road, isRoad, kmLeft } = useTripRoad(tracking?.trip_id, vehicleNow, tracking?.status === 'OUT_FOR_DELIVERY');

  // The status is asked for again and again, the order lines are not: fetch them once more when it moves on
  const listed = orders.data?.find((item) => item.id === id)?.status;
  const { refetch: refetchOrders } = orders;
  useEffect(() => {
    if (tracking && listed && tracking.status !== listed) void refetchOrders();
  }, [tracking, listed, refetchOrders]);

  if (isLoading || orders.isLoading) return <div className="p-8 text-center text-slate-500">{t('common.loading')}</div>;
  const order = orders.data?.find((item) => item.id === id);
  if (!order || !tracking) {
    return (
      <div>
        <ErrorState title={say('Could not open this order')} message={(error ?? orders.error)?.message ?? ''} onRetry={() => { void refetch(); void orders.refetch(); }} />
      </div>
    );
  }

  const status = tracking.status;
  const text = orderStatusText(status, isKn);
  const onTheWay = status === 'OUT_FOR_DELIVERY';
  const vehicle = vehicleNow;
  const destination = tracking.destination ?? order.location;
  const eta = onTheWay ? demo?.eta ?? tracking.eta_minutes : null;
  const canCancel = status === 'PLACED' || status === 'CONFIRMED';
  const showCode = status !== 'DELIVERED' && status !== 'CANCELLED';
  const deliveryCode = code.data ?? tracking.delivery_otp ?? order.delivery_otp;
  const reachedSteps = STEPS.filter(({ reached }) => reached.includes(status)).length;
  // All of them one after the other when the page opens, later only the step that is new
  const already = fills.current.length;
  for (let i = already; i < reachedSteps; i += 1) fills.current.push((i - already) * 0.26);
  const headline = status === 'DELIVERED'
    ? isKn ? 'ತಲುಪಿದೆ' : 'It is in your kitchen'
    : onTheWay
      ? eta != null
        ? isKn ? `ಸುಮಾರು ${clockText(hourInKarnataka() + eta / 60, 5)}ಕ್ಕೆ ಬರುತ್ತದೆ` : `Reaches you about ${clockText(hourInKarnataka() + eta / 60, 5)}`
        : isKn ? 'ದಾರಿಯಲ್ಲಿದೆ' : 'On the way to you'
      : `${formatDate(order.delivery_date)}, ${slotLabel(order.slot)}`;
  const card = 'p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800';

  return (
    <div className="flex flex-col gap-4">
      <button type="button" onClick={() => navigate('/buyer/orders')} className="self-start min-h-[44px] flex items-center gap-1.5 text-sm font-bold text-slate-600 dark:text-slate-300">
        <ArrowLeft className="h-4 w-4" />
        {t('buyer.ordersTitle')}
      </button>

      <section className="overflow-hidden rounded-2xl bg-primary text-white">
        {status !== 'CANCELLED' && (
          <TripScene
            moving={onTheWay}
            km={kmLeft}
            city={status === 'DELIVERED' || (kmLeft != null && kmLeft < 12) ? 1 : 0}
            hour={status === 'DELIVERED' ? 8.5 : undefined}
            className="h-44 sm:h-56 2xl:h-72"
          />
        )}
        <div className="border-t-8 border-trim p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2>{headline}</h2>
              <p className="mt-1 text-blue-100">
                {onTheWay && kmLeft != null
                  ? <><Odometer className="text-xl font-bold text-white">{kmLeft.toFixed(kmLeft < 10 ? 1 : 0)}</Odometer> {isKn ? 'ಕಿ.ಮೀ. ದೂರದಲ್ಲಿದೆ' : 'km to go by road'}</>
                  : say('Order #{id}', { id: order.id.slice(0, 8) })}
              </p>
            </div>
            {!onTheWay && status !== 'DELIVERED' && <StatusBadge status={text.label} variant={text.tone} />}
          </div>
          {status !== 'CANCELLED' && (
            <ol className="mt-5 grid grid-cols-4">
              {STEPS.map(({ label, kn }, index) => {
                const done = index < reachedSteps;
                return (
                  <li key={label} aria-current={index === reachedSteps - 1 ? 'step' : undefined} className={done ? 'text-white' : 'text-blue-200'}>
                    <span className="flex items-center">
                      <span className="h-4 w-4 shrink-0 rounded-full border-2 border-blue-200">
                        {done && <span className="step-dot -m-0.5 block h-4 w-4 rounded-full bg-sign-400" style={{ animationDelay: `${fills.current[index] + 0.2}s` }} />}
                      </span>
                      <span className={`h-1 flex-1 bg-blue-400/50 ${index === STEPS.length - 1 ? 'invisible' : ''}`}>{index < reachedSteps - 1 && <span className="step-line block h-full bg-sign-400" style={{ animationDelay: `${fills.current[index + 1]}s` }} />}</span>
                    </span>
                    <span className={`mt-1.5 block pr-2 text-sm leading-tight ${done ? 'font-semibold' : ''}`}>{isKn ? kn : label}</span>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px] 2xl:grid-cols-[minmax(0,1fr)_480px] lg:items-start">
        <div className="space-y-4">
          {onTheWay && (vehicle || destination) && (
            <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800">
              <LiveMap
                center={(vehicle || destination)!}
                zoom={13}
                vehicles={vehicle ? [{ id: 'delivery', name: tracking.driver?.name, location: vehicle, speed_kmh: vehicle.speed_kmh, eta_minutes: eta ?? undefined }] : []}
                stops={destination ? [{ id: 'destination', type: 'DELIVERY', name: say('Your address'), location: destination, status: 'EN_ROUTE' }] : []}
                routePolyline={road}
                routeIsRoad={isRoad}
                followVehicle
                className="h-80 sm:h-[440px] w-full"
              />
              {!vehicle && <p className="p-3 text-sm text-slate-500">{say("The vehicle's position has not arrived yet.")}</p>}
              {road && !isRoad && <p className="p-3 text-sm text-slate-500">{say('The road service did not answer, so the dotted line is only the direction.')}</p>}
            </div>
          )}

          <section className={card}>
            <h3 className="font-black mb-2">{say('Produce')}</h3>
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {order.items.map((item) => {
                const line = lineTotals(item, status);
                return (
                  <li key={item.crop_id} className="py-2.5 flex justify-between gap-3">
                    <span>
                      <span className="font-bold block">{(isKn ? item.crop?.name_kn : item.crop?.name_en) ?? item.crop_name}</span>
                      <span className="text-slate-500">
                        {line.kg} kg × {formatPaiseToRupees(line.price)}
                        {line.kg !== item.qty_kg && ` · ${say('ordered {kg} kg', { kg: item.qty_kg })}`}
                        {item.rejected_kg ? ` · ${say('returned {kg} kg', { kg: item.rejected_kg })}` : ''}
                      </span>
                    </span>
                    <span className="font-bold">{formatPaiseToRupees(line.total)}</span>
                  </li>
                );
              })}
            </ul>
            <div className="pt-3 mt-1 border-t border-slate-200 dark:border-slate-700 text-sm space-y-1">
              {order.delivery_fee !== undefined && (
                <p className="flex justify-between gap-3">
                  <span>{say('Service and delivery')} <span className="text-slate-500">{feeSum(order.items.reduce((sum, item) => sum + lineTotals(item, order.status).kg, 0), order.delivery_fee)}</span></span>
                  <span className="font-bold">{formatPaiseToRupees(order.delivery_fee)}</span>
                </p>
              )}
              <p className="flex justify-between text-base font-black"><span>{say('Total')}</span><span>{formatPaiseToRupees(order.total)}</span></p>
            </div>
            <p className="text-sm text-slate-500 mt-3">{say(status === 'DELIVERED' ? 'Delivered to {address}' : 'Goes to {address}', { address: order.address })}</p>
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
              <CallButton name={tracking.driver.name} phone={tracking.driver.phone} label={say('Call driver')} className="w-full" />
            </section>
          )}

          {showCode && (
            <section className="space-y-3 rounded-2xl bg-sign-400 p-5 text-center text-ink">
              <h3 className="font-bold">{say('Delivery code')}</h3>
              {deliveryCode ? (
                <>
                  <p className="text-5xl font-bold tracking-[0.2em] font-mono">{deliveryCode}</p>
                  <button type="button" onClick={() => code.mutate(id)} disabled={code.isPending} className="min-h-[44px] text-sm font-bold underline underline-offset-4">{say('Code not working? Get a new one')}</button>
                </>
              ) : (
                <Button variant="outline" onClick={() => code.mutate(id)} disabled={code.isPending} className="w-full h-12 border-ink bg-white">{say('Show my code')}</Button>
              )}
              <p className="text-sm">{say('Give this code to the driver only after you have checked and weighed the produce.')}</p>
              {code.error && <Notice tone="error">{code.error.message}</Notice>}
            </section>
          )}

          {canCancel && (
            <section className="space-y-2">
              {cancel.error && <Notice tone="error">{cancel.error.message}</Notice>}
              {confirmingCancel ? (
                <div className="flex gap-2">
                  <Button variant="outline" onClick={() => setConfirmingCancel(false)} className="flex-1 h-11">{say('Keep order')}</Button>
                  <Button
                    variant="destructive"
                    disabled={cancel.isPending}
                    onClick={() => cancel.mutate(id, { onSuccess: () => { setConfirmingCancel(false); void refetch(); } })}
                    className="flex-1 h-11"
                  >
                    {say('Yes, cancel it')}
                  </Button>
                </div>
              ) : (
                <button type="button" onClick={() => setConfirmingCancel(true)} className="w-full min-h-[44px] text-sm font-bold text-slate-500 hover:text-red-600 underline underline-offset-4">
                  {say('Cancel this order')}
                </button>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
