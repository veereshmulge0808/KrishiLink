import React, { useMemo, useState } from 'react';
import { clickable } from '../../lib/clickable';
import { useCrops, useCreateCrop } from '../../features/catalog/hooks';
import {
  useFarmerListings,
  useCreateFarmerListing,
  useUpdateFarmerListing,
  useDeleteFarmerListing,
  useFarmerThreshold,
} from '../../features/listings/hooks';
import { useAuthStore } from '../../stores/authStore';
import { useMarketplaceEvents } from '../../lib/realtime/marketplaceEvents';
import { Crop, FarmerListing } from '../../types';
import { CropIcon } from '../../components/crop/CropIcon';
import { KgInput } from '../../components/forms/KgInput';
import { Button } from '../../components/ui/button';
import { Sheet, SheetHeader, SheetTitle, SheetDescription } from '../../components/ui/sheet';
import {
  CheckCircle2,
  AlertTriangle,
  Trash2,
  Clock,
  Truck,
  Plus,
  Search,
  Pencil,
  Calendar,
  AlertCircle,
  Sparkles,
  Loader2,
  Leaf,
} from 'lucide-react';
import { formatDate, formatPaiseToRupees } from '../../lib/format';
import { unitPrice } from '../../lib/orderText';
import { useTranslation } from 'react-i18next';
import { CardSkeleton } from '../../components/common/Skeletons';
import { EmptyState } from '../../components/common/EmptyState';
import { ErrorState } from '../../components/common/ErrorState';
import { ApiError } from '../../lib/api/client';

function getIstDate(offsetDays = 0): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(
    new Date(Date.now() + offsetDays * 86_400_000),
  );
}

function toFriendlyError(err: unknown, fallback: string): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

const CROP_CATEGORIES: { id: Crop['category']; labelEn: string; labelKn: string; emoji: string }[] = [
  { id: 'fruit_veg', labelEn: 'Fruit Veg', labelKn: 'ಹಣ್ಣು-ತರಕಾರಿ', emoji: '🍅' },
  { id: 'roots', labelEn: 'Roots & Tubers', labelKn: 'ಗೆಡ್ಡೆ-ಗೆಣಸು', emoji: '🥔' },
  { id: 'leafy', labelEn: 'Leafy Greens', labelKn: 'ಸೊಪ್ಪುಗಳು', emoji: '🥬' },
  { id: 'gourds', labelEn: 'Gourds', labelKn: 'ಬಳ್ಳಿ ತರಕಾರಿ', emoji: '🥒' },
  { id: 'herbs', labelEn: 'Herbs & Spices', labelKn: 'ಮಸಾಲೆ ಸೊಪ್ಪು', emoji: '🌿' },
];

export const FarmerToday: React.FC = () => {
  const { t, i18n } = useTranslation();
  const isKn = i18n.language === 'kn';
  const farmerId = useAuthStore((s) => s.user?.id);

  useMarketplaceEvents();

  const [search, setSearch] = useState('');
  const {
    data: crops = [],
    isLoading: cropsLoading,
    isError: cropsError,
    error: cropsErrObj,
    refetch: refetchCrops,
  } = useCrops({ query: search.trim() || undefined });
  const {
    data: listings = [],
    isLoading: listingsLoading,
    isError: listingsError,
    refetch: refetchListings,
  } = useFarmerListings(farmerId);
  const { data: thresholdData } = useFarmerThreshold(farmerId);

  const createCropMutation = useCreateCrop();
  const createListingMutation = useCreateFarmerListing();
  const updateListingMutation = useUpdateFarmerListing();
  const deleteListingMutation = useDeleteFarmerListing();

  const todayStr = useMemo(() => getIstDate(0), []);
  const tomorrowStr = useMemo(() => getIstDate(1), []);

  // Post / Edit harvest sheet state
  const [selectedCrop, setSelectedCrop] = useState<Crop | null>(null);
  const [editingListing, setEditingListing] = useState<FarmerListing | null>(null);
  const [kgValue, setKgValue] = useState<number>(50);
  const [listingDate, setListingDate] = useState<string>(tomorrowStr);
  const [readyByTime, setReadyByTime] = useState<string>('06:00 AM');
  const [isCustomTime, setIsCustomTime] = useState(false);
  const [customTimeInput, setCustomTimeInput] = useState('06:15'); // 24h HH:MM for native input
  const [sheetError, setSheetError] = useState<string | null>(null);

  // Inline page-level error (e.g. delete failure)
  const [actionError, setActionError] = useState<string | null>(null);

  // Add New Crop modal state
  const [addCropOpen, setAddCropOpen] = useState(false);
  const [newCropNameEn, setNewCropNameEn] = useState('');
  const [newCropNameKn, setNewCropNameKn] = useState('');
  const [newCropCategory, setNewCropCategory] = useState<Crop['category']>('fruit_veg');
  const [newCropOrganic, setNewCropOrganic] = useState(false);
  const [newCropPriceLow, setNewCropPriceLow] = useState('25');
  const [newCropPriceHigh, setNewCropPriceHigh] = useState('35');
  const [postImmediately, setPostImmediately] = useState(true);
  const [newCropKg, setNewCropKg] = useState<string>('50');
  const [newCropReadyTime, setNewCropReadyTime] = useState<string>('06:00');
  const [newCropDate, setNewCropDate] = useState<string>(tomorrowStr);
  const [addCropError, setAddCropError] = useState<string | null>(null);

  // Full catalog lookup (unfiltered by search) so duplicate detection always works
  const { data: allCrops = [] } = useCrops();
  const existingCropMatch = useMemo(() => {
    const q = newCropNameEn.trim().toLowerCase();
    if (!q) return null;
    return allCrops.find((c) => c.name_en.trim().toLowerCase() === q) || null;
  }, [allCrops, newCropNameEn]);

  // Confirmation view state
  const [confirmationListing, setConfirmationListing] = useState<FarmerListing | null>(null);

  const readyTimes = ['05:00 AM', '05:30 AM', '06:00 AM', '06:30 AM', '07:00 AM'];

  const postedKgByCrop = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of listings) {
      if (l.status === 'ELIGIBLE' || l.status === 'SCHEDULED' || l.status === 'INELIGIBLE') {
        map.set(l.crop_id, (map.get(l.crop_id) || 0) + l.est_kg);
      }
    }
    return map;
  }, [listings]);

  const getMinThresholdForCrop = (cropId: string): number => {
    const override = thresholdData?.crop_thresholds?.[cropId];
    if (override && override > 0) return override;
    return thresholdData?.default_min_kg || 20;
  };

  const formatCropPriceLabel = (crop: Crop): string => {
    if (crop.price.high > 0) {
      const price = `${formatPaiseToRupees(unitPrice(crop))}/${crop.unit}`;
      return crop.price_is_indicative ? `${isKn ? 'ಸುಮಾರು' : 'About'} ${price}` : price;
    }
    return isKn ? 'ಬೆಲೆ ನಿಗದಿ ಬಾಕಿ' : 'Price pending';
  };

  const getEffectiveReadyTime = () => {
    return isCustomTime ? customTimeInput || '06:00' : readyByTime;
  };

  const handleOpenCropSheet = (crop: Crop) => {
    setSheetError(null);
    setEditingListing(null);
    setSelectedCrop(crop);
    setKgValue(Math.max(50, getMinThresholdForCrop(crop.id)));
    setListingDate(tomorrowStr);
    setReadyByTime('06:00 AM');
    setIsCustomTime(false);
  };

  const handleOpenEditSheet = (listing: FarmerListing) => {
    setSheetError(null);
    const matchingCrop =
      listing.crop ||
      crops.find((c) => c.id === listing.crop_id) ||
      ({
        id: listing.crop_id,
        name_en: listing.crop_name || 'Crop',
        name_kn: listing.crop_name_kn || listing.crop_name || 'Crop',
        category: (listing.category as Crop['category']) || 'fruit_veg',
        unit: 'kg',
        min_order_kg: 5,
        shelf_life_days: 3,
        is_organic: listing.is_organic,
        price: { low: 0, high: 0, currency: 'INR_PAISE_PER_KG', date: todayStr },
        image_emoji: '🥗',
      } as Crop);

    setEditingListing(listing);
    setSelectedCrop(matchingCrop);
    setKgValue(listing.est_kg);
    setListingDate(listing.listing_date || tomorrowStr);
    if (listing.ready_by && readyTimes.includes(listing.ready_by)) {
      setReadyByTime(listing.ready_by);
      setIsCustomTime(false);
    } else {
      setReadyByTime('06:00 AM');
      setIsCustomTime(false);
    }
  };

  const handleSubmitHarvest = async () => {
    if (!selectedCrop || kgValue <= 0) return;
    setSheetError(null);
    const finalReadyTime = getEffectiveReadyTime();
    try {
      let res: FarmerListing;
      if (editingListing) {
        res = await updateListingMutation.mutateAsync({
          id: editingListing.id,
          data: {
            est_kg: kgValue,
            ready_by: finalReadyTime,
            listing_date: listingDate,
          },
        });
      } else {
        res = await createListingMutation.mutateAsync({
          farmer_id: farmerId,
          crop_id: selectedCrop.id,
          est_kg: kgValue,
          ready_by: finalReadyTime,
          listing_date: listingDate,
        });
      }
      setSelectedCrop(null);
      setEditingListing(null);
      setConfirmationListing(res);
    } catch (err) {
      setSheetError(toFriendlyError(err, 'Could not post your harvest. Please try again.'));
    }
  };

  const handleDeleteListing = async (id: string) => {
    setActionError(null);
    try {
      await deleteListingMutation.mutateAsync(id);
    } catch (err) {
      setActionError(toFriendlyError(err, 'Unable to cancel this listing right now.'));
    }
  };

  const handleCreateCrop = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddCropError(null);

    const trimmedName = newCropNameEn.trim();
    if (trimmedName.length < 2) {
      setAddCropError(isKn ? 'ದಯವಿಟ್ಟು ಬೆಳೆ ಹೆಸರನ್ನು ನಮೂದಿಸಿ' : 'Please enter a valid crop name (at least 2 characters).');
      return;
    }

    const low = Number(newCropPriceLow);
    const high = Number(newCropPriceHigh);
    const hasPrice = newCropPriceLow.trim() !== '' || newCropPriceHigh.trim() !== '';
    if (hasPrice && (!Number.isFinite(low) || !Number.isFinite(high) || low <= 0 || high < low)) {
      setAddCropError(isKn ? 'ಸರಿಯಾದ ಬೆಲೆ ಶ್ರೇಣಿಯನ್ನು ನಮೂದಿಸಿ' : 'Enter a valid price range (High must be ≥ Low, both > 0).');
      return;
    }
    const parsedKg = Number(newCropKg);
    if (postImmediately && (!Number.isFinite(parsedKg) || parsedKg <= 0)) {
      setAddCropError(isKn ? 'ಪ್ರಮಾಣವು 0 ಕೆಜಿಗಿಂತ ಹೆಚ್ಚಿರಬೇಕು' : 'Harvest quantity must be greater than 0 kg.');
      return;
    }

    try {
      let targetCrop: Crop;
      if (existingCropMatch) {
        targetCrop = existingCropMatch;
      } else {
        targetCrop = await createCropMutation.mutateAsync({
          name_en: trimmedName,
          name_kn: newCropNameKn.trim() || undefined,
          category: newCropCategory,
          is_organic: newCropOrganic,
          price_low: hasPrice ? low : undefined,
          price_high: hasPrice ? high : undefined,
        });
      }

      if (postImmediately) {
        const posted = await createListingMutation.mutateAsync({
          farmer_id: farmerId,
          crop_id: targetCrop.id,
          est_kg: parsedKg,
          ready_by: newCropReadyTime || '06:00',
          listing_date: newCropDate,
        });
        setAddCropOpen(false);
        resetAddCropForm();
        setConfirmationListing(posted);
      } else {
        setAddCropOpen(false);
        resetAddCropForm();
        handleOpenCropSheet(targetCrop);
      }
    } catch (err) {
      setAddCropError(toFriendlyError(err, 'Could not add crop. Please check your connection and try again.'));
    }
  };

  const resetAddCropForm = () => {
    setNewCropNameEn('');
    setNewCropNameKn('');
    setNewCropCategory('fruit_veg');
    setNewCropOrganic(false);
    setNewCropPriceLow('25');
    setNewCropPriceHigh('35');
    setPostImmediately(true);
    setNewCropKg('50');
    setNewCropReadyTime('06:00');
    setNewCropDate(tomorrowStr);
    setAddCropError(null);
  };

  const isSubmitting = createListingMutation.isPending || updateListingMutation.isPending;
  const activeThreshold = selectedCrop ? getMinThresholdForCrop(selectedCrop.id) : 20;
  const willBeEligible = kgValue >= activeThreshold;
  const isAddingCrop = createCropMutation.isPending || createListingMutation.isPending;

  return (
    <div className="flex flex-col gap-4 pb-6">
      {/* Header + Add New Crop Button */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white leading-tight">
            {t('farmer.todayTitle')}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {isKn
              ? 'ಬೆಳೆ ಆಯ್ಕೆ ಮಾಡಿ ಅಥವಾ ಹೊಸ ಬೆಳೆ ಸೇರಿಸಿ — ಪೋಸ್ಟ್ ಮಾಡಿದ ಬೆಳೆ ತಕ್ಷಣ ಖರೀದಿದಾರರಿಗೆ ಕಾಣಿಸುತ್ತದೆ'
              : 'Tap any crop or add your own — eligible posts go live on the Buyer marketplace instantly'}
          </p>
        </div>

        <Button
          type="button"
          size="sm"
          onClick={() => {
            resetAddCropForm();
            setAddCropOpen(true);
          }}
          className="shrink-0 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-sm flex items-center gap-1.5"
        >
          <Plus className="h-4 w-4" />
          <span>{isKn ? 'ಹೊಸ ಬೆಳೆ' : 'Add Crop'}</span>
        </Button>
      </div>

      {/* Crops beside posted harvests on wide screens, one above the other on phones */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(320px,380px)] lg:items-start">
      <section className="flex flex-col gap-4 min-w-0">
      {/* Search Bar */}
      <div className="relative">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={isKn ? 'ಬೆಳೆ ಹುಡುಕಿ (ಉದಾ: ಟೊಮೆಟೊ, ಈರುಳ್ಳಿ)...' : 'Search crops (e.g. Tomato, Onion, Brinjal)...'}
          className="w-full rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 pl-10 pr-4 py-2.5 text-sm font-semibold text-slate-900 outline-none shadow-sm focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 dark:text-white"
        />
      </div>

      {/* Inline action error banner */}
      {actionError && (
        <div className="p-3 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs font-semibold text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{actionError}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-red-500 font-bold hover:underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Big Icon Grid of Crops */}
      {cropsLoading ? (
        <CardSkeleton count={6} />
      ) : cropsError ? (
        <ErrorState
          title="Could not load crops"
          message={toFriendlyError(cropsErrObj, 'Please check your connection and try again.')}
          onRetry={() => refetchCrops()}
        />
      ) : crops.length === 0 ? (
        <div className="p-8 rounded-3xl bg-white dark:bg-slate-900 border-2 border-dashed border-slate-200 dark:border-slate-800 text-center space-y-3">
          <p className="text-4xl">🌱</p>
          <p className="font-black text-base text-slate-900 dark:text-white">
            {search.trim()
              ? isKn
                ? `"${search}" ಬೆಳೆ ಕಂಡುಬಂದಿಲ್ಲ`
                : `No crop matched "${search}"`
              : isKn
                ? 'ಇನ್ನೂ ಯಾವುದೇ ಬೆಳೆಗಳು ಲಭ್ಯವಿಲ್ಲ'
                : 'No crops in the catalog yet'}
          </p>
          <p className="text-xs text-slate-500 max-w-xs mx-auto">
            {isKn
              ? 'ನಿಮ್ಮ ಬೆಳೆಯನ್ನು ಈಗಲೇ ಸೇರಿಸಿ ಮತ್ತು ಖರೀದಿದಾರರಿಗಾಗಿ ಪೋಸ್ಟ್ ಮಾಡಿ.'
              : 'Add your crop now and post your ready harvest directly to buyers.'}
          </p>
          <Button
            type="button"
            onClick={() => {
              resetAddCropForm();
              if (search.trim()) setNewCropNameEn(search.trim());
              setAddCropOpen(true);
            }}
            className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl"
          >
            <Plus className="h-4 w-4 mr-1.5" />
            {search.trim()
              ? isKn
                ? `"${search.trim()}" ಸೇರಿಸಿ & ಪೋಸ್ಟ್ ಮಾಡಿ`
                : `Add & Post "${search.trim()}"`
              : isKn
                ? 'ನಿಮ್ಮ ಮೊದಲ ಬೆಳೆ ಸೇರಿಸಿ'
                : 'Add Your First Crop'}
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {crops.map((crop) => {
            const postedKg = postedKgByCrop.get(crop.id) || 0;
            return (
              <div
                key={crop.id}
                {...clickable(() => handleOpenCropSheet(crop))}
                className={`relative p-4 rounded-3xl bg-white dark:bg-slate-900 border-2 transition-all cursor-pointer flex flex-col items-center text-center select-none active:scale-95 min-h-[150px] justify-between ${
                  postedKg > 0
                    ? 'border-emerald-400 shadow-sm hover:border-emerald-600'
                    : 'border-slate-200/80 hover:border-emerald-500 hover:shadow-md dark:border-slate-800'
                }`}
              >
                {postedKg > 0 && (
                  <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 text-[10px] font-black">
                    {postedKg} kg
                  </span>
                )}
                {crop.is_organic && (
                  <span
                    className="absolute top-2.5 left-2.5 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded-full border border-emerald-200 dark:bg-emerald-950 dark:border-emerald-800 dark:text-emerald-300"
                    title="Organic"
                  >
                    <Leaf className="h-3 w-3 inline" />
                  </span>
                )}

                <CropIcon
                  emoji={crop.image_emoji}
                  cropId={crop.id}
                  name={crop.name_en}
                  size="xl"
                  className="mb-1"
                />
                <div>
                  <h4 className="font-black text-base sm:text-lg text-slate-900 dark:text-white leading-tight">
                    {isKn ? crop.name_kn : crop.name_en}
                  </h4>
                  <p className="text-xs text-slate-500 font-semibold">
                    {isKn ? crop.name_en : crop.name_kn}
                  </p>
                  <span
                    className={`text-[11px] font-bold block mt-1 ${
                      crop.price.high > 0
                        ? 'text-emerald-600'
                        : 'text-amber-600'
                    }`}
                  >
                    {formatCropPriceLabel(crop)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      </section>

      <aside className="flex flex-col gap-4 min-w-0 lg:sticky lg:top-24">
      {/* Listings load error */}
      {listingsError && (
        <ErrorState
          title="Could not load your posted harvests"
          message="Tap retry to refresh your harvest submissions."
          onRetry={() => refetchListings()}
        />
      )}

      {/* Today's & Upcoming declared list */}
      {!listingsLoading && !listingsError && listings.length === 0 && (
        <EmptyState
          title={isKn ? 'ಇನ್ನೂ ಬೆಳೆ ಪೋಸ್ಟ್ ಮಾಡಿಲ್ಲ' : 'Nothing posted yet'}
          description={isKn ? 'ಬೆಳೆ ಆಯ್ಕೆ ಮಾಡಿ, ತೂಕ ನಮೂದಿಸಿ.' : 'Choose a crop and enter how many kg will be ready.'}
          className="hidden lg:flex"
        />
      )}
      {!listingsLoading && listings.length > 0 && (
        <div className="p-4 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-black text-xs sm:text-sm text-slate-900 dark:text-white uppercase tracking-wider">
              {isKn ? 'ನಿಮ್ಮ ಪೋಸ್ಟ್ ಮಾಡಿದ ಬೆಳೆಗಳು' : 'Your Posted Harvests'} ({listings.length})
            </h4>
            <span className="text-xs text-emerald-600 font-bold whitespace-nowrap">
              {listings.reduce((sum, l) => sum + l.est_kg, 0)} kg total
            </span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {listings.map((l) => {
              const displayName = isKn
                ? l.crop?.name_kn || l.crop_name_kn || l.crop?.name_en || l.crop_name || 'Crop'
                : l.crop?.name_en || l.crop_name || 'Crop';
              const canModify =
                l.status === 'DRAFT' || l.status === 'ELIGIBLE' || l.status === 'INELIGIBLE';
              const statusMeta =
                l.status === 'ELIGIBLE'
                  ? { label: isKn ? '✓ ಖರೀದಿದಾರರಿಗೆ ಲೈವ್' : '✓ Live for Buyers & Eligible', cls: 'text-emerald-700 font-bold' }
                  : l.status === 'SCHEDULED'
                    ? { label: isKn ? '✓ ಪಿಕಪ್ ನಿಗದಿಯಾಗಿದೆ' : '✓ Scheduled for Pickup', cls: 'text-blue-700 font-bold' }
                    : l.status === 'COLLECTED'
                      ? { label: isKn ? '✓ ಸಂಗ್ರಹಿಸಲಾಗಿದೆ' : '✓ Collected', cls: 'text-emerald-800 font-bold' }
                      : { label: isKn ? '⚠ ಕನಿಷ್ಠ ಮಿತಿಗಿಂತ ಕಡಿಮೆ' : `⚠ Below ${l.min_kg_applied} kg threshold`, cls: 'text-amber-700 font-bold' };

              return (
                <div
                  key={l.id}
                  className="py-3 flex items-center justify-between gap-2 first:pt-0 last:pb-0"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <CropIcon
                      emoji={l.crop?.image_emoji}
                      cropId={l.crop_id}
                      name={l.crop?.name_en || l.crop_name}
                      size="sm"
                      className="shrink-0"
                    />
                    <div className="min-w-0">
                      <h5 className="font-black text-sm text-slate-900 dark:text-white truncate">
                        {displayName} · {l.est_kg} kg
                      </h5>
                      <p className="text-xs text-slate-500 flex flex-wrap items-center gap-x-1.5">
                        <span>{formatDate(l.listing_date)}</span>
                        {l.ready_by && <span>· {isKn ? 'ಸಿದ್ಧ' : 'Ready by'} {l.ready_by}</span>}
                        <span className={`w-full ${statusMeta.cls}`}>{statusMeta.label}</span>
                      </p>
                    </div>
                  </div>

                  {canModify && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleOpenEditSheet(l)}
                        className="p-2 text-slate-400 hover:text-emerald-600 rounded-lg"
                        aria-label="Edit submission"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteListing(l.id)}
                        disabled={deleteListingMutation.isPending}
                        className="p-2 text-slate-400 hover:text-red-500 rounded-lg disabled:opacity-40"
                        aria-label="Cancel submission"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      </aside>
      </div>

      {/* Bottom Sheet: Post or Edit Harvest */}
      <Sheet
        open={!!selectedCrop}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedCrop(null);
            setEditingListing(null);
            setSheetError(null);
          }
        }}
        side="bottom"
      >
        {selectedCrop && (
          <div className="space-y-4 max-h-[85vh] overflow-y-auto pr-1">
            <SheetHeader>
              <div className="flex items-center gap-3">
                <CropIcon
                  emoji={selectedCrop.image_emoji}
                  cropId={selectedCrop.id}
                  name={selectedCrop.name_en}
                  size="md"
                />
                <div>
                  <SheetTitle className="text-xl">
                    {editingListing ? (isKn ? 'ಬದಲಾವಣೆ ಮಾಡಿ: ' : 'Edit Post: ') : ''}
                    {isKn ? selectedCrop.name_kn : selectedCrop.name_en}
                  </SheetTitle>
                  <SheetDescription>
                    {t('farmer.enterKg')} · {formatCropPriceLabel(selectedCrop)}
                  </SheetDescription>
                </div>
              </div>
            </SheetHeader>

            {sheetError && (
              <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs font-semibold text-red-700 dark:text-red-300 flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{sheetError}</span>
              </div>
            )}

            {/* Collection Date Selector */}
            <div className="space-y-2">
              <label className="text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                <Calendar className="h-4 w-4 text-emerald-600" />
                <span>{isKn ? 'ಕಟಾವು ದಿನಾಂಕ' : 'Collection Date'}</span>
              </label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={!!editingListing}
                  onClick={() => setListingDate(todayStr)}
                  className={`py-2 px-2 rounded-xl text-xs font-bold border transition-all disabled:opacity-50 ${
                    listingDate === todayStr
                      ? 'border-emerald-600 bg-emerald-600 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300'
                  }`}
                >
                  {isKn ? 'ಇಂದು' : 'Today'}
                </button>
                <button
                  type="button"
                  disabled={!!editingListing}
                  onClick={() => setListingDate(tomorrowStr)}
                  className={`py-2 px-2 rounded-xl text-xs font-bold border transition-all disabled:opacity-50 ${
                    listingDate === tomorrowStr
                      ? 'border-emerald-600 bg-emerald-600 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300'
                  }`}
                >
                  {isKn ? 'ನಾಳೆ' : 'Tomorrow'}
                </button>
                <input
                  type="date"
                  disabled={!!editingListing}
                  value={listingDate}
                  min={todayStr}
                  onChange={(e) => setListingDate(e.target.value)}
                  className="py-1.5 px-2 rounded-xl text-xs font-bold border border-slate-200 bg-slate-50 text-slate-900 dark:bg-slate-800 dark:border-slate-700 dark:text-white disabled:opacity-50"
                />
              </div>
            </div>

            {/* Ready By Time Selector */}
            <div className="space-y-2">
              <label className="text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-emerald-600" />
                <span>{isKn ? 'ಕಟಾವು ಯಾವಾಗ ಸಿದ್ಧವಾಗಿರುತ್ತದೆ?' : 'Ready By What Time?'}</span>
              </label>

              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {readyTimes.map((tm) => (
                  <button
                    key={tm}
                    type="button"
                    onClick={() => {
                      setReadyByTime(tm);
                      setIsCustomTime(false);
                    }}
                    className={`py-2 px-1 rounded-xl text-xs font-bold border transition-all ${
                      !isCustomTime && readyByTime === tm
                        ? 'border-emerald-600 bg-emerald-600 text-white shadow-sm'
                        : 'border-slate-200 bg-slate-50 text-slate-700 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {tm}
                  </button>
                ))}

                <button
                  type="button"
                  onClick={() => setIsCustomTime(true)}
                  className={`py-2 px-1 rounded-xl text-xs font-bold border transition-all ${
                    isCustomTime
                      ? 'border-emerald-600 bg-emerald-600 text-white shadow-sm'
                      : 'border-slate-200 bg-slate-50 text-slate-700 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300'
                  }`}
                >
                  {isKn ? 'ಬೇರೆ ಸಮಯ' : 'Custom'}
                </button>
              </div>

              {isCustomTime && (
                <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 rounded-xl border border-emerald-200 dark:border-emerald-800 flex items-center gap-3">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-200 shrink-0">
                    {isKn ? 'ಸಮಯ ಆಯ್ಕೆ:' : 'Exact Time:'}
                  </label>
                  <input
                    type="time"
                    value={customTimeInput}
                    onChange={(e) => setCustomTimeInput(e.target.value)}
                    className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 p-2 text-xs font-bold text-slate-900 dark:text-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              )}

              {/* Pickup Arrival Notification Box */}
              <div className="p-3 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-start gap-2.5 text-xs">
                <Truck className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                <p className="text-slate-600 dark:text-slate-300 font-medium leading-snug">
                  {isKn
                    ? `ಸಿದ್ಧ ಸಮಯ ${getEffectiveReadyTime()} ಆದ ನಂತರ 30–45 ನಿಮಿಷಗಳಲ್ಲಿ ವಾಹನ ನಿಮ್ಮ ಹೊಲಕ್ಕೆ ಬರುತ್ತದೆ.`
                    : `Village collection truck arrives ~30–45 mins after ${getEffectiveReadyTime()}.`}
                </p>
              </div>
            </div>

            {/* Big Numpad Kg Input */}
            <KgInput value={kgValue} onChange={setKgValue} />

            {/* Live Eligibility Indicator */}
            <div
              className={`p-3 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                willBeEligible
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300'
                  : 'bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-300'
              }`}
            >
              {willBeEligible ? (
                <>
                  <Sparkles className="h-4 w-4 shrink-0" />
                  <span>
                    {isKn
                      ? `ಖರೀದಿದಾರರಿಗೆ ತಕ್ಷಣ ಲೈವ್ ಆಗುತ್ತದೆ (ಕನಿಷ್ಠ ${activeThreshold} ಕೆಜಿ ಪೂರೈಸಿದೆ)`
                      : `Will go live on the Buyer marketplace immediately (meets ${activeThreshold} kg min).`}
                  </span>
                </>
              ) : (
                <>
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>
                    {isKn
                      ? `ಕನಿಷ್ಠ ಮಿತಿ ${activeThreshold} ಕೆಜಿಗಿಂತ ಕಡಿಮೆಯಿದೆ. ಒಗ್ಗೂಡಿಸುವಿಕೆಗಾಗಿ ದಾಖಲಾಗುತ್ತದೆ.`
                      : `Below your ${activeThreshold} kg threshold — saved for route consolidation.`}
                  </span>
                </>
              )}
            </div>

            {/* Post / Save CTA */}
            <Button
              onClick={handleSubmitHarvest}
              disabled={kgValue <= 0 || isSubmitting}
              size="xl"
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-black text-base shadow-lg flex items-center justify-center gap-2 min-h-[56px]"
            >
              {isSubmitting ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-5 w-5" />
              )}
              <span>
                {editingListing
                  ? isKn
                    ? `ಬದಲಾವಣೆ ಉಳಿಸಿ (${kgValue} kg)`
                    : `Save Changes (${kgValue} kg)`
                  : isKn
                    ? `ಪೋಸ್ಟ್ ಮಾಡಿ (${kgValue} kg)`
                    : `Post to Marketplace (${kgValue} kg)`}
              </span>
            </Button>
          </div>
        )}
      </Sheet>

      {/* Bottom Sheet: Add New Crop (+ Optional Instant Post) */}
      <Sheet
        open={addCropOpen}
        onOpenChange={(open) => {
          setAddCropOpen(open);
          if (!open) setAddCropError(null);
        }}
        side="bottom"
      >
        <form onSubmit={handleCreateCrop} className="space-y-4 max-h-[85vh] overflow-y-auto pr-1">
          <SheetHeader>
            <SheetTitle className="text-xl flex items-center gap-2">
              <Plus className="h-5 w-5 text-emerald-600" />
              <span>{isKn ? 'ಹೊಸ ಬೆಳೆ ಸೇರಿಸಿ' : 'Add & Post a New Crop'}</span>
            </SheetTitle>
            <SheetDescription>
              {isKn
                ? 'ಪಟ್ಟಿಯಲ್ಲಿ ಇಲ್ಲದ ಬೆಳೆಯನ್ನು ಸೇರಿಸಿ ಮತ್ತು ಖರೀದಿದಾರರಿಗೆ ತಕ್ಷಣ ತೋರಿಸಿ'
                : 'Add a crop not yet in the catalog and optionally post your ready harvest immediately'}
            </SheetDescription>
          </SheetHeader>

          {addCropError && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs font-semibold text-red-700 dark:text-red-300 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{addCropError}</span>
            </div>
          )}

          {existingCropMatch && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-2">
              <span>
                {isKn
                  ? `"${existingCropMatch.name_kn}" ಈಗಾಗಲೇ ಪಟ್ಟಿಯಲ್ಲಿದೆ — ನೇರವಾಗಿ ಪೋಸ್ಟ್ ಮಾಡಲಾಗುವುದು.`
                  : `"${existingCropMatch.name_en}" already exists in the catalog — submitting will post your harvest directly to Buyers.`}
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                {isKn ? 'ಬೆಳೆಯ ಹೆಸರು (English) *' : 'Crop Name (English) *'}
              </label>
              <input
                type="text"
                required
                value={newCropNameEn}
                onChange={(e) => setNewCropNameEn(e.target.value)}
                placeholder="e.g. Brinjal, Green Chilli, Spinach"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-900 p-2.5 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                {isKn ? 'ಕನ್ನಡ ಹೆಸರು (ಐಚ್ಛಿಕ)' : 'Kannada Name (Optional)'}
              </label>
              <input
                type="text"
                value={newCropNameKn}
                onChange={(e) => setNewCropNameKn(e.target.value)}
                placeholder="ಉದಾ: ಬದನೆಕಾಯಿ"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-900 p-2.5 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
              {isKn ? 'ವರ್ಗ' : 'Category'}
            </label>
            <div className="flex flex-wrap gap-2">
              {CROP_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setNewCropCategory(cat.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-all ${
                    newCropCategory === cat.id
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-slate-50 text-slate-700 border-slate-200 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300'
                  }`}
                >
                  {cat.emoji} {isKn ? cat.labelKn : cat.labelEn}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                {isKn ? 'ಕನಿಷ್ಠ ಬೆಲೆ (₹/kg)' : 'Indicative Low (₹/kg)'}
              </label>
              <input
                type="number"
                min="1"
                step="1"
                value={newCropPriceLow}
                onChange={(e) => setNewCropPriceLow(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-900 p-2.5 text-sm font-bold"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                {isKn ? 'ಗರಿಷ್ಠ ಬೆಲೆ (₹/kg)' : 'Indicative High (₹/kg)'}
              </label>
              <input
                type="number"
                min="1"
                step="1"
                value={newCropPriceHigh}
                onChange={(e) => setNewCropPriceHigh(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-900 p-2.5 text-sm font-bold"
              />
            </div>
          </div>

          <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs">
            <label className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={newCropOrganic}
                onChange={(e) => setNewCropOrganic(e.target.checked)}
                className="rounded accent-emerald-600 h-4 w-4"
              />
              <span>{isKn ? 'ಸಾವಯವ ಬೆಳೆ (Organic)' : 'Certified Organic Produce'}</span>
            </label>

            <label className="font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={postImmediately}
                onChange={(e) => setPostImmediately(e.target.checked)}
                className="rounded accent-emerald-600 h-4 w-4"
              />
              <span>{isKn ? 'ಈಗಲೇ ಪೋಸ್ಟ್ ಮಾಡಿ' : 'Post harvest now'}</span>
            </label>
          </div>

          {postImmediately && (
            <div className="grid grid-cols-3 gap-2 text-xs p-3 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
              <div>
                <label className="font-bold block mb-1">{isKn ? 'ಪ್ರಮಾಣ (kg)' : 'Quantity (kg)'}</label>
                <input
                  type="number"
                  min="1"
                  step="any"
                  inputMode="numeric"
                  value={newCropKg}
                  onChange={(e) => setNewCropKg(e.target.value.replace(/^0+(?=\d)/, ''))}
                  placeholder="e.g. 100"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 dark:bg-slate-900 p-2 font-bold"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">{isKn ? 'ದಿನಾಂಕ' : 'Date'}</label>
                <input
                  type="date"
                  min={todayStr}
                  value={newCropDate}
                  onChange={(e) => setNewCropDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 dark:bg-slate-900 p-2 font-bold"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">{isKn ? 'ಸಿದ್ಧ ಸಮಯ' : 'Ready By'}</label>
                <input
                  type="time"
                  value={newCropReadyTime}
                  onChange={(e) => setNewCropReadyTime(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 dark:bg-slate-900 p-2 font-bold"
                />
              </div>
            </div>
          )}

          <Button
            type="submit"
            disabled={isAddingCrop || newCropNameEn.trim().length < 2}
            size="xl"
            className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-black text-base shadow-lg min-h-[54px] flex items-center justify-center gap-2"
          >
            {isAddingCrop ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <CheckCircle2 className="h-5 w-5" />
            )}
            <span>
              {existingCropMatch
                ? isKn
                  ? `${existingCropMatch.name_kn} ಪೋಸ್ಟ್ ಮಾಡಿ`
                  : `Post ${existingCropMatch.name_en} to Buyers`
                : postImmediately
                  ? isKn
                    ? 'ಬೆಳೆ ಸೇರಿಸಿ & ಪೋಸ್ಟ್ ಮಾಡಿ'
                    : 'Add Crop & Post to Buyers'
                  : isKn
                    ? 'ಬೆಳೆ ಸೇರಿಸಿ'
                    : 'Add Crop to Catalog'}
            </span>
          </Button>
        </form>
      </Sheet>

      {/* Confirmation View (Full Screen Modal) */}
      {confirmationListing && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-white dark:bg-slate-900 md:bg-black/60 md:dark:bg-black/60 md:flex md:items-center md:justify-center">
        <div role="dialog" aria-modal="true" className="min-h-full md:min-h-0 w-full max-w-md mx-auto p-6 flex flex-col justify-between gap-6 bg-white dark:bg-slate-900 md:rounded-3xl md:shadow-2xl">
          <div className="my-auto text-center space-y-4 w-full max-w-sm mx-auto">
            <div
              className={`h-20 w-20 rounded-full mx-auto flex items-center justify-center ${
                confirmationListing.status === 'ELIGIBLE'
                  ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400'
                  : 'bg-amber-100 text-amber-600 dark:bg-amber-950 dark:text-amber-400'
              }`}
            >
              {confirmationListing.status === 'ELIGIBLE' ? (
                <CheckCircle2 className="h-10 w-10" />
              ) : (
                <AlertTriangle className="h-10 w-10" />
              )}
            </div>

            <h2 className="text-2xl font-black text-slate-900 dark:text-white">
              {confirmationListing.status === 'ELIGIBLE'
                ? isKn
                  ? 'ಖರೀದಿದಾರರ ಮಾರುಕಟ್ಟೆಯಲ್ಲಿ ಪೋಸ್ಟ್ ಆಗಿದೆ!'
                  : 'Posted to Buyer Marketplace!'
                : isKn
                  ? 'ಕಟಾವು ದಾಖಲಾಗಿದೆ'
                  : 'Harvest Recorded'}
            </h2>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-left space-y-2 text-xs">
              <div className="flex justify-between font-bold">
                <span>{isKn ? 'ಬೆಳೆ' : 'Crop'}:</span>
                <span>
                  {isKn
                    ? confirmationListing.crop?.name_kn || confirmationListing.crop_name_kn || confirmationListing.crop_name
                    : confirmationListing.crop?.name_en || confirmationListing.crop_name}
                </span>
              </div>
              <div className="flex justify-between font-bold">
                <span>{isKn ? 'ಸಿದ್ಧವಿರುವ ಪ್ರಮಾಣ' : 'Quantity'}:</span>
                <span className="text-emerald-600 text-sm">{confirmationListing.est_kg} kg</span>
              </div>
              <div className="flex justify-between font-bold">
                <span>{isKn ? 'ದಿನಾಂಕ' : 'Collection Date'}:</span>
                <span>{confirmationListing.listing_date}</span>
              </div>
              {confirmationListing.ready_by && (
                <div className="flex justify-between font-bold">
                  <span>{isKn ? 'ಸಿದ್ಧ ಸಮಯ' : 'Ready by'}:</span>
                  <span>{confirmationListing.ready_by}</span>
                </div>
              )}
              <div className="flex justify-between font-bold">
                <span>{isKn ? 'ಸ್ಥಿತಿ' : 'Marketplace Status'}:</span>
                <span
                  className={
                    confirmationListing.status === 'ELIGIBLE'
                      ? 'text-emerald-600'
                      : 'text-amber-600'
                  }
                >
                  {confirmationListing.status === 'ELIGIBLE'
                    ? isKn
                      ? 'ಖರೀದಿದಾರರಿಗೆ ಕಾಣಿಸುತ್ತಿದೆ'
                      : 'Visible to Buyers'
                    : isKn
                      ? 'ಮಿತಿಗಿಂತ ಕಡಿಮೆ'
                      : `Below ${confirmationListing.min_kg_applied} kg threshold`}
                </span>
              </div>
            </div>

            <p className="text-xs text-slate-500">
              {confirmationListing.status === 'ELIGIBLE'
                ? isKn
                  ? 'ಖರೀದಿದಾರರು ಈಗ ನಿಮ್ಮ ಬೆಳೆಯನ್ನು ನೋಡಬಹುದು ಮತ್ತು ಆರ್ಡರ್ ಮಾಡಬಹುದು. ಪಿಕಪ್ ವಾಹನವನ್ನು ನಿಗದಿಪಡಿಸಲಾಗುತ್ತದೆ.'
                  : 'Buyers can now view this crop and its available quantity live on the Buyer portal.'
                : isKn
                  ? `ಗಮನಿಸಿ: ನಿಮ್ಮ ಕನಿಷ್ಠ ಮಿತಿ ${confirmationListing.min_kg_applied} ಕೆಜಿಗಿಂತ ಕಡಿಮೆಯಿದೆ. ಒಟ್ಟುಗೂಡಿಸುವಿಕೆ ಆದಾಗ ವಾಹನ ನಿಗದಿಯಾಗುತ್ತದೆ.`
                  : `Below your ${confirmationListing.min_kg_applied} kg minimum threshold. Dispatch will group nearby farms if eligible.`}
            </p>
          </div>

          <Button
            size="xl"
            onClick={() => setConfirmationListing(null)}
            className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-black text-base shadow-lg"
          >
            {isKn ? 'ಮುಕ್ತಾಯ (Done)' : 'Done'}
          </Button>
        </div>
        </div>
      )}
    </div>
  );
};
