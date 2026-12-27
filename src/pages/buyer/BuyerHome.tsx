import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, RotateCcw, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '../../components/common/EmptyState';
import { Odometer } from '../../components/common/Odometer';
import { ErrorState } from '../../components/common/ErrorState';
import { FeeSteps } from '../../components/common/FeeSteps';
import { TableSkeleton } from '../../components/common/Skeletons';
import { CropGrid } from '../../components/crop/CropGrid';
import { CropIcon } from '../../components/crop/CropIcon';
import { TripScene } from '../../components/road/TripScene';
import { hourInKarnataka } from '../../components/road/sky';
import { useMyBuyerProfile } from '../../features/accounts/hooks';
import { useCrops } from '../../features/catalog/hooks';
import { useOrders } from '../../features/orders/hooks';
import { useCart } from '../../features/orders/useCart';
import { useReorder } from '../../features/orders/useReorder';
import { useClosingTimes } from '../../features/pricing/hooks';
import { hourOf, sayTime } from '../../lib/closing';
import { formatPaiseToRupees } from '../../lib/format';
import { useMarketplaceEvents } from '../../lib/realtime/marketplaceEvents';

const weekday = (offset: number, isKn: boolean) =>
  new Date(Date.now() + offset * 86_400_000).toLocaleDateString(isKn ? 'kn-IN' : 'en-IN', { weekday: 'long', timeZone: 'Asia/Kolkata' });

/** Hour of the day in Karnataka, refreshed every half minute */
function useHour() {
  const [hour, setHour] = useState(hourInKarnataka);
  useEffect(() => {
    const timer = window.setInterval(() => setHour(hourInKarnataka()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  return hour;
}

export const BuyerHome: React.FC = () => {
  const { t, i18n } = useTranslation();
  const isKn = i18n.language === 'kn';
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [organic, setOrganic] = useState(false);
  const [fromFarms, setFromFarms] = useState(false);
  useMarketplaceEvents();

  const { data: profile } = useMyBuyerProfile();
  const { data: orders = [] } = useOrders();
  const { reorder, ready } = useReorder();
  const cart = useCart();
  const hour = useHour();
  const closes = useClosingTimes().order;
  const { data: crops = [], isLoading, isError, refetch } = useCrops({
    query: search.trim() || undefined,
    category,
    organic: organic || undefined,
    has_farmer_supply: fromFarms || undefined,
  });

  const onTheRoad = orders.find(({ status }) => status === 'OUT_FOR_DELIVERY');
  const last = orders.find(({ status }) => status !== 'CANCELLED');
  const minutesLeft = Math.max(0, Math.floor((hourOf(closes) - hour) * 60));
  const day = weekday(minutesLeft > 0 ? 1 : 2, isKn);
  const left = minutesLeft >= 60
    ? isKn ? `${Math.floor(minutesLeft / 60)} ಗಂಟೆ ${minutesLeft % 60} ನಿಮಿಷ` : `${Math.floor(minutesLeft / 60)} h ${minutesLeft % 60} min`
    : isKn ? `${minutesLeft} ನಿಮಿಷ` : `${minutesLeft} min`;

  const chip = (on: boolean) =>
    `min-h-[44px] shrink-0 rounded-lg border px-3.5 font-medium ${on ? 'border-ink bg-ink text-white dark:border-white dark:bg-white dark:text-ink' : 'border-slate-300 bg-white hover:border-ink dark:border-slate-700 dark:bg-slate-900'}`;

  return (
    <div className="flex flex-col gap-6">
      <section className="relative overflow-hidden rounded-2xl bg-primary text-white">
        <TripScene moving={!!onTheRoad} city={onTheRoad ? 1 : 0} loaded={!!onTheRoad || hour > 5} maxLorry={210} lorryShare={0.42} className="h-36 sm:h-44 2xl:h-60" />
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3 border-t-8 border-trim px-4 py-4 sm:px-6">
          <div>
            <h2>{onTheRoad ? (isKn ? 'ನಿಮ್ಮ ಆರ್ಡರ್ ದಾರಿಯಲ್ಲಿದೆ' : 'Your order is on the road') : isKn ? `${day} ಬೆಳಿಗ್ಗೆಗೆ ಆರ್ಡರ್ ಮಾಡಿ` : `Order for ${day} morning`}</h2>
            <p className="mt-1 text-blue-100">
              {!onTheRoad && (minutesLeft > 0
                ? isKn ? `${sayTime(closes, true)}ರವರೆಗೆ. ಇನ್ನೂ ${left} ಇದೆ.` : `Open until ${sayTime(closes, false)} today, ${left} left.`
                : isKn ? 'ಇಂದಿನ ಸಮಯ ಮುಗಿದಿದೆ, ಮುಂದಿನ ದಿನಕ್ಕೆ ತಲುಪುತ್ತದೆ.' : 'Today’s list has closed, so this goes with the next one.')}{' '}
              <Link to="/buyer/account" className="underline underline-offset-4 hover:text-white">
                {profile?.address ? (isKn ? `ತಲುಪಿಸುವ ಸ್ಥಳ: ${profile.address}` : `To ${profile.address}`) : isKn ? 'ವಿಳಾಸ ಸೇರಿಸಿ' : 'Add your address'}
              </Link>
            </p>
          </div>
          {onTheRoad && (
            <Link to={`/buyer/orders/${onTheRoad.id}`} viewTransition className="board flex min-h-[48px] items-center gap-2 rounded-lg bg-sign-400 px-5 font-bold text-ink hover:bg-sign-300">
              {isKn ? 'ಲಾರಿ ಎಲ್ಲಿದೆ ನೋಡಿ' : 'See where it is'}
              <ArrowRight className="h-5 w-5" />
            </Link>
          )}
        </div>
      </section>

      {last && ready && !search && (
        <button
          type="button"
          onClick={() => reorder(last)}
          className="board hop-over flex w-full items-center gap-3 rounded-2xl bg-sign-400 px-4 py-3.5 text-left text-ink hover:bg-sign-300 sm:px-6"
        >
          <RotateCcw className="h-6 w-6 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block text-lg font-bold leading-tight">{isKn ? 'ಕಳೆದ ಆರ್ಡರ್ ಮತ್ತೆ ಮಾಡಿ' : 'Same as last time'}</span>
            <span className="block truncate">
              {last.items.map((item) => `${(isKn ? item.crop?.name_kn : item.crop?.name_en) ?? item.crop_name} ${item.qty_kg} kg`).join(', ')}
            </span>
          </span>
          <span className="hidden shrink-0 sm:flex">
            {last.items.slice(0, 5).map((item) => <CropIcon key={item.crop_id} cropId={item.crop_id} name={item.crop?.name_en ?? item.crop_name} />)}
          </span>
        </button>
      )}

      <section className="flex flex-col gap-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={isKn ? 'ತರಕಾರಿ ಹುಡುಕಿ' : 'Find a vegetable'}
            aria-label={isKn ? 'ತರಕಾರಿ ಹುಡುಕಿ' : 'Find a vegetable'}
            className="h-12 w-full rounded-lg border border-slate-300 bg-white pl-11 pr-4 dark:border-slate-700 dark:bg-slate-900"
          />
        </div>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
          {['all', 'fruit_veg', 'roots', 'leafy', 'gourds', 'herbs'].map((id) => (
            <button key={id} type="button" aria-pressed={category === id} onClick={() => setCategory(id)} className={chip(category === id)}>
              {t(`buyer.categories.${id}`)}
            </button>
          ))}
          <button type="button" aria-pressed={fromFarms} onClick={() => setFromFarms(!fromFarms)} className={chip(fromFarms)}>
            {isKn ? 'ರೈತರು ಪಟ್ಟಿ ಮಾಡಿದ್ದು' : 'Listed by farmers'}
          </button>
          <button type="button" aria-pressed={organic} onClick={() => setOrganic(!organic)} className={chip(organic)}>{t('buyer.organicOnly')}</button>
        </div>

        {cart.ready && (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
            <p>
              <span className="block font-semibold">{isKn ? 'ಸೇವೆ ಮತ್ತು ಡೆಲಿವರಿ ಶುಲ್ಕ' : 'Service and delivery fee'}</span>
              <span className="text-slate-600 dark:text-slate-300">{isKn ? 'ಹೆಚ್ಚು ಆರ್ಡರ್ ಮಾಡಿದರೆ ಕೆಜಿ ಶುಲ್ಕ ಕಡಿಮೆ.' : 'The bigger the whole order, the less per kg.'}</span>
            </p>
            <FeeSteps steps={cart.steps} kg={cart.kg} isKn={isKn} className="sm:w-[26rem]" />
          </div>
        )}

        {isLoading ? (
          <TableSkeleton rows={6} />
        ) : isError ? (
          <ErrorState onRetry={() => refetch()} />
        ) : crops.length === 0 ? (
          <EmptyState
            icon={<CropIcon size="lg" />}
            title={isKn ? 'ಯಾವುದೂ ಸಿಗಲಿಲ್ಲ' : 'Nothing matches'}
            description={isKn ? 'ಬೇರೆ ಹೆಸರು ಅಥವಾ ವರ್ಗ ಪ್ರಯತ್ನಿಸಿ.' : 'Try another name, or show the whole list.'}
            actionLabel={isKn ? 'ಎಲ್ಲವನ್ನೂ ತೋರಿಸಿ' : 'Show the whole list'}
            onAction={() => { setSearch(''); setCategory('all'); setOrganic(false); setFromFarms(false); }}
          />
        ) : (
          <CropGrid crops={crops} />
        )}
      </section>

      {cart.lines.length > 0 && (
        <Link
          to="/buyer/cart"
          viewTransition
          className="board sheet-up fixed inset-x-4 bottom-[calc(74px+env(safe-area-inset-bottom))] z-30 mx-auto flex min-h-[60px] max-w-xl items-center justify-between gap-3 rounded-xl border-2 border-ink bg-sign-400 px-4 text-ink hover:bg-sign-300 md:bottom-6"
        >
          <span>
            <span className="block text-lg font-bold leading-tight tabular-nums"><Odometer>{cart.ready ? formatPaiseToRupees(cart.total) : '…'}</Odometer></span>
            <span className="block text-sm font-medium">{Math.round(cart.kg * 10) / 10} kg{isKn ? ', ಡೆಲಿವರಿ ಸೇರಿ' : ', with delivery'}</span>
          </span>
          <span className="flex items-center gap-2 font-bold">{isKn ? 'ಬುಟ್ಟಿ ನೋಡಿ' : 'Open basket'} <ArrowRight className="h-5 w-5" /></span>
        </Link>
      )}
    </div>
  );
};
