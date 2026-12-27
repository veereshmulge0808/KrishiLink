import React from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useCropDetail, useCropMarketplaceListings } from '../../features/catalog/hooks';
import { useMarketplaceEvents } from '../../lib/realtime/marketplaceEvents';
import { useCartStore } from '../../stores/cartStore';
import { cropArt } from '../../components/crop/CropIcon';
import { CrateStack } from '../../components/scale/CrateStack';
import { formatDate } from '../../lib/format';
import { UnitPrice } from '../../components/crop/UnitPrice';
import { QuantityStepper } from '../../components/crop/QuantityStepper';
import { ArrowLeft } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { ErrorState } from '../../components/common/ErrorState';
import { useTranslation } from 'react-i18next';
import { useSay } from '../../i18n/say';

export const CropDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const isKn = i18n.language === 'kn';
  const say = useSay();

  useMarketplaceEvents();

  const { data: crop, isLoading, isError, refetch } = useCropDetail(id || '');
  const { data: farmerListings = [], isLoading: listingsLoading } = useCropMarketplaceListings(id || '');
  const { items, addItem, updateQty } = useCartStore();

  if (isLoading) {
    return <div className="p-8 text-center text-slate-500">{t('common.loading')}</div>;
  }

  if (isError || !crop) {
    return (
      <div className="p-4">
        <ErrorState
          title={say('Crop unavailable')}
          message={say("We could not load this crop's latest harvest details.")}
          onRetry={() => refetch()}
        />
      </div>
    );
  }

  const quantityInCart = items[crop.id]?.qty_kg || 0;
  const hasPrice = crop.price && crop.price.high > 0;
  const totalFarmerKg = crop.farmer_available_kg ?? 0;

  const days = (count: number) => (isKn ? `${count} ದಿನ` : count === 1 ? '1 day' : `${count} days`);

  return (
    <div className="flex flex-col gap-4">
      <button type="button" onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/buyer'))} className="flex min-h-[44px] items-center gap-1.5 self-start font-medium text-slate-600 hover:text-ink dark:text-slate-300">
        <ArrowLeft className="h-5 w-5" />
        {t('common.back')}
      </button>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,4fr)] lg:items-start lg:gap-10">
        <section>
          <div style={{ viewTransitionName: 'crop' } as React.CSSProperties} className="flex items-end justify-center overflow-hidden rounded-2xl bg-sign-400 px-6 pt-8">
            <CrateStack kg={60} crop={cropArt(crop.name_en, crop.id)} className="aspect-[5/3] w-full max-w-sm 2xl:max-w-lg" />
          </div>
          <div className="mt-5 flex items-start justify-between gap-4">
            <div>
              <h2>{isKn ? crop.name_kn : crop.name_en}</h2>
              <p className="text-slate-600 dark:text-slate-300">{isKn ? crop.name_en : crop.name_kn}{crop.is_organic && (isKn ? ', ಸಾವಯವ' : ', organic')}</p>
            </div>
            {hasPrice && (
              <p className="text-right">
                <UnitPrice crop={crop} className="text-3xl" />
                <span className="block text-sm text-slate-600 dark:text-slate-300">
                  {crop.price_is_indicative ? (isKn ? 'ಹಿಂದಿನ ಬೆಲೆ' : 'Last known price') : isKn ? 'ಆರ್ಡರ್ ಮಾಡಿದಾಗ ಬೆಲೆ ನಿಗದಿ' : 'Fixed when you order'}
                </span>
              </p>
            )}
          </div>

          {hasPrice ? (
            <div className="mt-5 max-w-xs">
              <QuantityStepper
                value={quantityInCart}
                min={crop.min_order_kg}
                step={5}
                unit={crop.unit}
                onChange={(qty) => (qty > 0 && quantityInCart === 0 ? addItem(crop, qty) : updateQty(crop.id, qty))}
              />
            </div>
          ) : (
            <p className="mt-5 font-medium text-sign-700 dark:text-sign-400">
              {isKn ? 'ಇಂದಿನ ಬೆಲೆ ಇನ್ನೂ ಬಂದಿಲ್ಲ. ಬಂದ ನಂತರ ಆರ್ಡರ್ ಮಾಡಬಹುದು.' : 'Today’s price is not out yet. You can order once it is.'}
            </p>
          )}
          {quantityInCart > 0 && (
            <Button onClick={() => navigate('/buyer/cart', { viewTransition: true })} variant="amber" size="lg" className="mt-3 w-full max-w-xs">{t('buyer.viewCart')} ({quantityInCart} kg)</Button>
          )}
          <p className="mt-4 text-slate-600 dark:text-slate-300">
            {isKn
              ? `ಕನಿಷ್ಠ ${crop.min_order_kg} kg. ತಂಪಾದ ಜಾಗದಲ್ಲಿ ${days(crop.shelf_life_days)} ಉಳಿಯುತ್ತದೆ.`
              : `Sold from ${crop.min_order_kg} kg. Keeps ${days(crop.shelf_life_days)}.`}
          </p>
        </section>

        <section>
          <h3 className="flex items-baseline justify-between gap-3 border-b-2 border-ink pb-2 text-lg font-semibold dark:border-slate-300">
            {isKn ? 'ಯಾರ ಹೊಲದಿಂದ' : 'Who is harvesting it'}
            <span className="tabular-nums">{Math.round(totalFarmerKg)} kg</span>
          </h3>
          {listingsLoading ? (
            <p className="py-4 text-slate-600 dark:text-slate-300">{t('common.loading')}</p>
          ) : farmerListings.length === 0 ? (
            <p className="py-4 text-slate-600 dark:text-slate-300">
              {isKn ? 'ಮುಂದಿನ ದಿನಕ್ಕೆ ಯಾವ ರೈತರೂ ಇನ್ನೂ ಪಟ್ಟಿ ಮಾಡಿಲ್ಲ. ಹಬ್‌ನಲ್ಲಿರುವುದರಿಂದ ಕಳುಹಿಸಬಹುದು.' : 'No farmer has listed it for the next collection yet. We may still fill your order from the hub.'}
            </p>
          ) : (
            <ul>
              {farmerListings.map((listing) => (
                <li key={listing.id} className="flex items-center justify-between gap-4 border-b border-slate-200 py-3 dark:border-slate-800">
                  <div className="min-w-0">
                    <p className="font-semibold">{listing.farmer_name}</p>
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                      {[listing.village, listing.taluk].filter(Boolean).join(', ') || (isKn ? 'ಊರು ಬರೆದಿಲ್ಲ' : 'Village not recorded')}
                      {', '}{formatDate(listing.listing_date)}{listing.ready_by && ` ${listing.ready_by}`}
                    </p>
                  </div>
                  <span className="shrink-0 text-lg font-bold tabular-nums">{Math.round(listing.est_kg)} {listing.unit}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
};
