import React, { useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Clock, Edit3, MapPin, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '../../components/common/EmptyState';
import { FeeSteps } from '../../components/common/FeeSteps';
import { Odometer } from '../../components/common/Odometer';
import { TripScene } from '../../components/road/TripScene';
import { cropArt, CropIcon } from '../../components/crop/CropIcon';
import { QuantityStepper } from '../../components/crop/QuantityStepper';
import { UnitPrice } from '../../components/crop/UnitPrice';
import { Button } from '../../components/ui/button';
import { useCart } from '../../features/orders/useCart';
import { feeSum } from '../../lib/fees';
import { dropOut } from '../../lib/fly';
import { useGlide } from '../../lib/motion';
import { formatPaiseToRupees } from '../../lib/format';
import { DELIVERY_SLOTS } from '../../lib/orderText';
import { useCartStore } from '../../stores/cartStore';

export const Cart: React.FC = () => {
  const navigate = useNavigate();
  const { updateQty, clearCart, deliverySlot, setDeliverySlot } = useCartStore();
  const cart = useCart();
  const { t, i18n } = useTranslation();
  const isKn = i18n.language === 'kn';

  const { address } = cart;
  const next = cart.steps.find(({ from_kg }) => from_kg > cart.kg);
  const missing = next ? Math.ceil(next.from_kg - cart.kg) : 0;
  const rows = useRef<HTMLUListElement>(null);
  useGlide(rows, cart.lines.map(({ crop }) => crop.id).join());
  const takeOut = (id: string, delay = 0) => {
    const line = cart.lines.find(({ crop }) => crop.id === id);
    if (line) dropOut(rows.current?.querySelector(`[data-row="${CSS.escape(id)}"] svg`) ?? null, cropArt(line.crop.name_en, id), delay);
  };
  const emptyBasket = () => {
    cart.lines.forEach(({ crop }, i) => takeOut(crop.id, i * 45));
    clearCart();
  };

  if (cart.lines.length === 0) {
    return (
      <div className="w-full max-w-xl mx-auto">
        <EmptyState
          title={t('buyer.emptyCartTitle')}
          description={t('buyer.emptyCartDesc')}
          actionLabel={isKn ? 'ಮಾರುಕಟ್ಟೆಗೆ ಹೋಗಿ' : 'Go to the market'}
          onAction={() => navigate('/buyer')}
        />
      </div>
    );
  }

  return (
    <div className="w-full max-w-6xl mx-auto flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <button type="button" onClick={() => navigate('/buyer')} className="min-h-[44px] flex items-center gap-1.5 text-sm font-bold text-slate-600 dark:text-slate-300 hover:text-slate-900">
          <ArrowLeft className="h-4 w-4" />
          {isKn ? 'ಇನ್ನಷ್ಟು ಸೇರಿಸಿ' : 'Add more'}
        </button>
        <button type="button" onClick={emptyBasket} className="min-h-[44px] flex items-center gap-1.5 text-sm font-bold text-red-600 hover:text-red-700">
          <Trash2 className="h-4 w-4" />
          {isKn ? 'ಬುಟ್ಟಿ ಖಾಲಿ ಮಾಡಿ' : 'Empty basket'}
        </button>
      </div>

      <div className="overflow-hidden rounded-2xl bg-primary text-white">
        <TripScene moving={false} city={0} load={cart.lines.map(({ crop }) => cropArt(crop.name_en, crop.id)).filter((art, i, all) => all.indexOf(art) === i)} maxLorry={230} lorryShare={0.55} className="h-32 sm:h-40" />
        <h2 className="flex items-baseline justify-between gap-3 border-t-8 border-trim px-4 py-3 sm:px-6">
          {t('buyer.cartTitle')}
          <Odometer className="text-2xl">{`${cart.kg} kg`}</Odometer>
        </h2>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start">
        <ul ref={rows} className="rise relative space-y-3">
          {cart.lines.map(({ crop, qty_kg, total }, index) => (
            <li key={crop.id} data-row={crop.id} style={{ '--i': index } as React.CSSProperties} className="p-4 rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <CropIcon cropId={crop.id} name={crop.name_en} size="md" />
                <div className="min-w-0">
                  <h4 className="font-bold truncate">{isKn ? crop.name_kn : crop.name_en}</h4>
                  <UnitPrice crop={crop} className="text-sm" />
                  <p className="font-black text-primary">{formatPaiseToRupees(total)}</p>
                </div>
              </div>
              <div className="w-32 shrink-0">
                <QuantityStepper value={qty_kg} min={crop.min_order_kg} step={5} unit={crop.unit} onChange={(value) => { if (value <= 0) takeOut(crop.id); updateQty(crop.id, value); }} />
              </div>
            </li>
          ))}
        </ul>

        <div className="space-y-4">
          <fieldset className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <legend className="sr-only">{t('buyer.deliverySlot')}</legend>
            <p className="font-bold flex items-center gap-2 mb-3">
              <Clock className="h-4 w-4 text-primary" />
              {t('buyer.deliverySlot')}
            </p>
            <div className="grid grid-cols-2 gap-2">
              {DELIVERY_SLOTS.map((slot) => (
                <label
                  key={slot.id}
                  className={`min-h-[44px] px-3 py-2 rounded-xl border cursor-pointer text-sm font-semibold flex items-center gap-2 ${
                    deliverySlot === slot.id ? 'border-primary bg-emerald-50 dark:bg-emerald-950/40' : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <input type="radio" name="slot" checked={deliverySlot === slot.id} onChange={() => setDeliverySlot(slot.id)} className="accent-primary" />
                  {slot.label}
                </label>
              ))}
            </div>
          </fieldset>

          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <p className="font-bold flex items-center gap-2">
                <MapPin className="h-4 w-4 text-primary" />
                {t('buyer.deliveryAddress')}
              </p>
              <Link to="/buyer/account" className="text-sm font-bold text-primary flex items-center gap-1">
                <Edit3 className="h-3.5 w-3.5" />
                {address ? (isKn ? 'ಬದಲಿಸಿ' : 'Change') : isKn ? 'ಸೇರಿಸಿ' : 'Add'}
              </Link>
            </div>
            <p className={`text-sm ${address ? 'font-semibold' : 'text-amber-700 dark:text-amber-400'}`}>
              {address || (isKn ? 'ಡೆಲಿವರಿ ಪಡೆಯುವ ವಿಳಾಸ ಸೇರಿಸಿ.' : 'Add the address where your team receives deliveries.')}
            </p>
          </div>

          <dl className="p-4 rounded-2xl bg-slate-100 dark:bg-slate-800/80 space-y-2 text-sm">
            <div className="flex justify-between"><dt>{isKn ? 'ತೂಕ' : 'Weight'}</dt><dd className="font-bold">{cart.kg} kg</dd></div>
            <div className="flex justify-between"><dt>{isKn ? 'ತರಕಾರಿ' : 'Produce'}</dt><dd className="font-bold">{formatPaiseToRupees(cart.produce)}</dd></div>
            <div className="flex justify-between gap-3">
              <dt>{isKn ? 'ಸೇವೆ ಮತ್ತು ಡೆಲಿವರಿ' : 'Service and delivery'} <span className="block text-slate-600 dark:text-slate-300">{cart.ready && feeSum(cart.kg, cart.delivery)}</span></dt>
              <dd className="font-bold">{cart.ready ? formatPaiseToRupees(cart.delivery) : '…'}</dd>
            </div>
            {cart.ready && <FeeSteps steps={cart.steps} kg={cart.kg} isKn={isKn} />}
            {next && missing <= 30 && (
              <p className="font-semibold">
                {isKn
                  ? `ಇನ್ನೂ ${missing} kg ಸೇರಿಸಿದರೆ ಪೂರ್ತಿ ಆರ್ಡರ್‌ಗೆ ಶುಲ್ಕ ${formatPaiseToRupees(next.per_kg)}/kg.`
                  : `Add ${missing} kg and the fee is ${formatPaiseToRupees(next.per_kg)} per kg for the whole order.`}
              </p>
            )}
            <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex justify-between font-black text-base">
              <dt>{isKn ? 'ಒಟ್ಟು' : 'Total'}</dt><dd className="text-primary"><Odometer>{cart.ready ? formatPaiseToRupees(cart.total) : '…'}</Odometer></dd>
            </div>
          </dl>

          <Button onClick={() => navigate('/buyer/checkout', { viewTransition: true })} disabled={!address} size="xl" className="w-full font-black">
            {isKn ? 'ಆರ್ಡರ್ ಪರಿಶೀಲಿಸಿ' : 'Review order'}
            <ArrowRight className="h-5 w-5 ml-2" />
          </Button>
        </div>
      </div>
    </div>
  );
};
