import React from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useCropDetail, useCropMarketplaceListings } from '../../features/catalog/hooks';
import { useMarketplaceEvents } from '../../lib/realtime/marketplaceEvents';
import { useCartStore } from '../../stores/cartStore';
import { CropIcon } from '../../components/crop/CropIcon';
import { PriceRangeBadge } from '../../components/crop/PriceRangeBadge';
import { QuantityStepper } from '../../components/crop/QuantityStepper';
import { ArrowLeft, Sparkles, Clock, Leaf, Sprout, MapPin } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { ErrorState } from '../../components/common/ErrorState';
import { useTranslation } from 'react-i18next';

export const CropDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const isKn = i18n.language === 'kn';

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
          title="Crop unavailable"
          message="We could not load this crop's latest harvest details."
          onRetry={() => refetch()}
        />
      </div>
    );
  }

  const quantityInCart = items[crop.id]?.qty_kg || 0;
  const hasPrice = crop.price && crop.price.high > 0;
  const totalFarmerKg = crop.farmer_available_kg ?? 0;

  return (
    <div className="flex flex-col gap-5 p-4 sm:p-5">
      {/* Top back button */}
      <div>
        <button
          onClick={() => navigate(-1)}
          className="flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{t('common.back')}</span>
        </button>
      </div>

      {/* Hero display */}
      <div className="flex flex-col items-center justify-center p-6 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm text-center">
        <CropIcon emoji={crop.image_emoji} cropId={crop.id} name={crop.name_en} size="xl" className="mb-3" />
        <h2 className="text-2xl font-black text-slate-900 dark:text-white">
          {isKn ? crop.name_kn : crop.name_en}
        </h2>
        <p className="text-sm text-slate-500 font-semibold">
          {isKn ? crop.name_en : crop.name_kn}
        </p>

        {crop.is_organic && (
          <span className="inline-flex items-center gap-1 mt-2 text-xs font-bold text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200">
            <Leaf className="h-3.5 w-3.5 text-emerald-600" />
            <span>Certified Chemical-Free Organic</span>
          </span>
        )}

        {/* Price range display */}
        <div className="mt-5 p-4 bg-slate-50 dark:bg-slate-800 rounded-2xl w-full">
          <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
            {crop.price_is_indicative ? 'Indicative Price Range' : "Today's Target Price Range"}
          </p>
          {hasPrice ? (
            <>
              <PriceRangeBadge low={crop.price.low} high={crop.price.high} unit={crop.unit} />
              <p className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold mt-1">
                {crop.price_is_indicative
                  ? 'Latest published rate — confirmed at dispatch'
                  : 'Locked at confirmation: min(ML forecast p90, hub spot price)'}
              </p>
            </>
          ) : (
            <p className="text-sm font-bold text-amber-600 py-1">
              Price pending publication
            </p>
          )}
        </div>
      </div>

      {/* Live Farmer Harvests Available */}
      <div className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 font-black text-sm text-emerald-900 dark:text-emerald-200">
            <Sprout className="h-4 w-4 text-emerald-600" />
            <span>
              {isKn ? 'ರೈತರ ನೇರ ಕಟಾವು ಪೋಸ್ಟ್‌ಗಳು' : 'Direct Farmer Harvests'}
            </span>
          </div>
          <span className="text-xs font-black text-emerald-700 dark:text-emerald-300 bg-white dark:bg-slate-900 px-2.5 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-700">
            {Math.round(totalFarmerKg)} kg available
          </span>
        </div>

        {listingsLoading ? (
          <p className="text-xs text-slate-500">Checking live farmer availability...</p>
        ) : farmerListings.length === 0 ? (
          <p className="text-xs text-slate-600 dark:text-slate-300">
            No direct farm posts for upcoming collection yet. Hub stock may still fulfill your order.
          </p>
        ) : (
          <div className="space-y-2">
            {farmerListings.map((listing) => (
              <div
                key={listing.id}
                className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200/70 dark:border-emerald-800 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-black text-slate-900 dark:text-white truncate">
                    {listing.farmer_name}
                  </p>
                  <p className="text-slate-500 flex items-center gap-1 mt-0.5">
                    <MapPin className="h-3 w-3 shrink-0" />
                    <span className="truncate">
                      {[listing.village, listing.taluk, listing.district].filter(Boolean).join(', ') || 'Bengaluru Rural'}
                    </span>
                  </p>
                  <p className="text-slate-400 flex items-center gap-1 mt-0.5">
                    <Clock className="h-3 w-3 shrink-0" />
                    <span>
                      {listing.listing_date}
                      {listing.ready_by ? ` · Ready by ${listing.ready_by}` : ''}
                    </span>
                  </p>
                </div>

                <div className="text-right shrink-0">
                  <span className="text-base font-black text-emerald-700 dark:text-emerald-400 block">
                    {Math.round(listing.est_kg)} {listing.unit}
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                    {listing.status === 'SCHEDULED' ? 'Scheduled' : 'Ready'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Why price is a range explainer */}
      <div className="p-4 rounded-2xl bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 text-xs text-blue-900 dark:text-blue-200 space-y-1.5">
        <div className="flex items-center gap-1.5 font-bold">
          <Sparkles className="h-4 w-4 text-blue-600" />
          <span>Why does KrishiLink display a price range?</span>
        </div>
        <p className="leading-relaxed">
          Mandi auction rates fluctuate each morning based on weather and harvest arrivals. We collect directly from farms, locking your final price within this exact range upon dispatch confirmation.
        </p>
      </div>

      {/* Specifications */}
      <div className="grid grid-cols-2 gap-3 text-xs">
        <div className="p-3 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
          <span className="text-slate-400 block font-semibold">Minimum Order Quantity</span>
          <span className="text-base font-black text-slate-900 dark:text-white mt-1 block">
            {crop.min_order_kg} kg
          </span>
        </div>
        <div className="p-3 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
          <span className="text-slate-400 block font-semibold">Shelf Life</span>
          <span className="text-base font-black text-slate-900 dark:text-white mt-1 block">
            {crop.shelf_life_days} days fresh
          </span>
        </div>
      </div>

      {/* Stepper bar */}
      {hasPrice && (
        <div className="mt-4 p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <span className="text-xs text-slate-500 font-bold block">Order Quantity</span>
            <span className="text-xs text-slate-400">Step: 5 kg increments</span>
          </div>
          <div className="w-44">
            <QuantityStepper
              value={quantityInCart}
              min={crop.min_order_kg}
              step={5}
              unit={crop.unit}
              onChange={(qty) => {
                if (qty === 0) updateQty(crop.id, 0);
                else if (quantityInCart === 0) addItem(crop, qty);
                else updateQty(crop.id, qty);
              }}
            />
          </div>
        </div>
      )}

      {quantityInCart > 0 && (
        <Button
          onClick={() => navigate('/buyer/cart')}
          size="xl"
          className="w-full font-bold shadow-lg mt-2"
        >
          {t('buyer.viewCart')} ({quantityInCart} kg)
        </Button>
      )}
    </div>
  );
};
