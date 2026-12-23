import React, { useState } from 'react';
import { clickable } from '../../lib/clickable';
import { useNavigate } from 'react-router-dom';
import { Search, MapPin, ArrowRight, Clock, Sprout, RefreshCw } from 'lucide-react';
import { useCrops, useMarketplaceListings } from '../../features/catalog/hooks';
import { useMarketplaceEvents } from '../../lib/realtime/marketplaceEvents';
import { CropGrid } from '../../components/crop/CropGrid';
import { CropIcon } from '../../components/crop/CropIcon';
import { OrganicToggle } from '../../components/crop/OrganicToggle';
import { useMyBuyerProfile } from '../../features/accounts/hooks';
import { useCart } from '../../features/orders/useCart';
import { CardSkeleton } from '../../components/common/Skeletons';
import { ErrorState } from '../../components/common/ErrorState';
import { formatDate, formatPaiseToRupees } from '../../lib/format';
import { useTranslation } from 'react-i18next';

export const BuyerHome: React.FC = () => {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const isKn = i18n.language === 'kn';
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [isOrganicOnly, setIsOrganicOnly] = useState<boolean>(false);
  const [farmerSupplyOnly, setFarmerSupplyOnly] = useState<boolean>(false);

  useMarketplaceEvents();

  const { data: profile } = useMyBuyerProfile();
  const cart = useCart();
  const itemCount = cart.lines.length;

  const {
    data: crops = [],
    isLoading,
    isError,
    isFetching,
    refetch,
  } = useCrops({
    query: search.trim() || undefined,
    category: selectedCategory,
    organic: isOrganicOnly ? true : undefined,
    has_farmer_supply: farmerSupplyOnly ? true : undefined,
  });

  const { data: liveListings = [], refetch: refetchListings } = useMarketplaceListings({
    category: selectedCategory,
    query: search.trim() || undefined,
    organic: isOrganicOnly ? true : undefined,
  });

  const categories = [
    { id: 'all', label: t('buyer.categories.all'), emoji: '🌱' },
    { id: 'fruit_veg', label: t('buyer.categories.fruit_veg'), emoji: '🍅' },
    { id: 'roots', label: t('buyer.categories.roots'), emoji: '🥔' },
    { id: 'leafy', label: t('buyer.categories.leafy'), emoji: '🥬' },
    { id: 'gourds', label: isKn ? 'ಬಳ್ಳಿ ತರಕಾರಿ' : 'Gourds', emoji: '🥒' },
    { id: 'herbs', label: t('buyer.categories.herbs'), emoji: '🌿' },
  ];

  const handleRefreshAll = () => {
    refetch();
    refetchListings();
  };

  return (
    <div className="flex flex-col gap-3 p-3 sm:p-4">
      {/* Delivery location pin banner */}
      <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300 px-1">
        <div className="flex items-center gap-1.5">
          <MapPin className="h-4 w-4 text-primary shrink-0" />
          <span>
            {isKn ? 'ಡೆಲಿವರಿ' : 'Deliver to'}:{' '}
            <button type="button" onClick={() => navigate('/buyer/account')} className="text-left text-slate-900 dark:text-white underline underline-offset-2">
              {profile?.address || (isKn ? 'ವಿಳಾಸ ಸೇರಿಸಿ' : 'Add your address')}
            </button>
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleRefreshAll}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full dark:bg-emerald-950 dark:text-emerald-300 hover:bg-emerald-100"
            title="Refresh live farmer posts"
          >
            <RefreshCw className={`h-3 w-3 ${isFetching ? 'animate-spin' : ''}`} />
            <span>Live</span>
          </button>
        </div>
      </div>

      {/* Cutoff Banner */}
      <div className="flex items-center gap-2 p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs font-semibold shadow-sm">
        <Clock className="h-4 w-4 text-amber-600 shrink-0" />
        <span>{t('buyer.cutoffBanner')}</span>
      </div>

      {/* Freshly Posted by Farmers Live Feed */}
      {liveListings.length > 0 && (
        <div className="rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-black text-emerald-900 dark:text-emerald-200">
              <Sprout className="h-4 w-4 text-emerald-600" />
              <span>
                {isKn
                  ? `ರೈತರಿಂದ ನೇರ ಪೋಸ್ಟ್‌ಗಳು (${liveListings.length})`
                  : `Fresh from Farmers (${liveListings.length})`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setFarmerSupplyOnly((prev) => !prev)}
              className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border transition-all ${
                farmerSupplyOnly
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white text-emerald-700 border-emerald-300 dark:bg-slate-900 dark:text-emerald-300 dark:border-emerald-700'
              }`}
            >
              {farmerSupplyOnly
                ? isKn
                  ? 'ಎಲ್ಲಾ ತೋರಿಸಿ'
                  : 'Showing Farmer Posts'
                : isKn
                  ? 'ಇವುಗಳನ್ನೇ ಫಿಲ್ಟರ್ ಮಾಡಿ'
                  : 'Filter Only'}
            </button>
          </div>

          <div className="flex gap-2 overflow-x-auto pb-1">
            {liveListings.slice(0, 8).map((post) => (
              <button
                key={post.id}
                type="button"
                onClick={() => navigate(`/buyer/crop/${post.crop_id}`)}
                className="shrink-0 w-44 text-left p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-emerald-800 shadow-sm hover:border-emerald-500 transition-all"
              >
                <div className="flex items-center gap-2">
                  <CropIcon emoji={post.image_emoji} cropId={post.crop_id} name={post.crop_name_en} size="sm" />
                  <div className="min-w-0">
                    <p className="text-xs font-black text-slate-900 dark:text-white truncate">
                      {isKn ? post.crop_name_kn : post.crop_name_en}
                    </p>
                    <p className="text-[11px] font-extrabold text-emerald-600">
                      {Math.round(post.est_kg)} {post.unit} ready
                    </p>
                  </div>
                </div>
                <p className="text-[10px] text-slate-500 truncate mt-1.5 font-semibold">
                  {post.farmer_name}
                  {post.village ? ` · ${post.village}` : ''}
                </p>
                <p className="text-[10px] text-slate-400 font-medium">
                  {formatDate(post.listing_date)}
                  {post.ready_by ? ` · ${post.ready_by}` : ''}
                </p>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Sticky Search bar */}
      <div className="relative sticky top-14 z-20">
        <Search className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('buyer.searchPlaceholder')}
          className="w-full rounded-2xl border border-slate-200 bg-white/95 dark:border-slate-800 dark:bg-slate-900/95 backdrop-blur-md pl-10 pr-4 py-2.5 text-sm font-semibold text-slate-900 outline-none shadow-sm focus:border-primary focus:ring-2 focus:ring-primary/20 dark:text-white"
        />
      </div>

      {/* Filter Chips & Organic Toggle */}
      <div className="flex items-center justify-between gap-2 overflow-x-auto pb-1 pt-1">
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setFarmerSupplyOnly((prev) => !prev)}
            className={`flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-bold transition-all shrink-0 border ${
              farmerSupplyOnly
                ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
            }`}
          >
            <Sprout className="h-3.5 w-3.5" />
            <span>{isKn ? 'ಲೈವ್ ಬೆಳೆ' : 'Farmer Posts'}</span>
          </button>

          {categories.map((cat) => (
            <button
              key={cat.id}
              onClick={() => setSelectedCategory(cat.id)}
              className={`flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-bold transition-all shrink-0 ${
                selectedCategory === cat.id
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 shadow-sm'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800 hover:bg-slate-100'
              }`}
            >
              <span>{cat.emoji}</span>
              <span>{cat.label}</span>
            </button>
          ))}
        </div>

        <OrganicToggle
          isOrganicOnly={isOrganicOnly}
          onChange={setIsOrganicOnly}
          className="shrink-0"
        />
      </div>

      {/* Price locked note */}
      <div className="flex items-center justify-between text-[11px] text-slate-400 px-1">
        <span>{t('buyer.priceRangeNote')}</span>
        <span>Min order qty shown per crop</span>
      </div>

      {/* Crop Grid Catalog */}
      {isLoading ? (
        <CardSkeleton count={6} />
      ) : isError ? (
        <ErrorState onRetry={() => refetch()} />
      ) : crops.length === 0 ? (
        <div className="text-center py-12 text-slate-500 space-y-2">
          <p className="text-3xl">🔍</p>
          <p className="font-bold text-sm">
            {farmerSupplyOnly
              ? 'No active farmer posts match your current filter'
              : 'No vegetables matched your search'}
          </p>
          {farmerSupplyOnly && (
            <button
              type="button"
              onClick={() => setFarmerSupplyOnly(false)}
              className="text-xs font-bold text-emerald-600 hover:underline"
            >
              Show all catalog crops
            </button>
          )}
        </div>
      ) : (
        <CropGrid crops={crops} />
      )}

      {/* Sticky Bottom Cart Bar */}
      {itemCount > 0 && (
        <div className="fixed bottom-20 left-4 right-4 max-w-md mx-auto z-40 animate-in slide-in-from-bottom duration-200">
          <div
            {...clickable(() => navigate('/buyer/cart'))}
            className="flex items-center justify-between p-3 sm:p-3.5 rounded-2xl bg-emerald-600 text-white shadow-xl cursor-pointer hover:bg-emerald-700 transition-all active:scale-[0.98]"
          >
            <div>
              <p className="text-xs font-bold text-emerald-100 uppercase tracking-wider">
                {itemCount} {itemCount === 1 ? 'item' : 'items'} in basket
              </p>
              <p className="text-base font-black">
                {formatPaiseToRupees(cart.produce)}
              </p>
            </div>

            <div className="flex items-center gap-1.5 font-bold text-sm bg-white/20 px-3 py-1.5 rounded-xl">
              <span>{t('buyer.viewCart')}</span>
              <ArrowRight className="h-4 w-4" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
