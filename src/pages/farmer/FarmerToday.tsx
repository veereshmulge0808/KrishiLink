import React, { useMemo, useState } from 'react';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '../../components/common/EmptyState';
import { ErrorState } from '../../components/common/ErrorState';
import { Notice } from '../../components/common/Notice';
import { CardSkeleton } from '../../components/common/Skeletons';
import { CropIcon, StandingCrop } from '../../components/crop/CropIcon';
import { hourInKarnataka } from '../../components/road/sky';
import { CRATE_KG } from '../../components/scale/CrateStack';
import { Slip } from '../../components/scale/Slip';
import { Button } from '../../components/ui/button';
import { Sheet } from '../../components/ui/sheet';
import { useCrops } from '../../features/catalog/hooks';
import { useCreateFarmerListing, useDeleteFarmerListing, useFarmerListings, useFarmerThreshold, useUpdateFarmerListing } from '../../features/listings/hooks';
import { useClosingTimes } from '../../features/pricing/hooks';
import { ApiError } from '../../lib/api/client';
import { hourOf, sayTime } from '../../lib/closing';
import { formatPaiseToRupees, getIstDateString } from '../../lib/format';
import { unitPrice } from '../../lib/orderText';
import { useMarketplaceEvents } from '../../lib/realtime/marketplaceEvents';
import { useAuthStore } from '../../stores/authStore';
import { Crop, FarmerListing } from '../../types';
import { AddCropSheet } from './AddCropSheet';
import { dayLabel, errorText, openDays } from './harvest';
import { HarvestSheet } from './HarvestSheet';

/** The server takes nothing for a day after its list has closed */
const isClosed = (error: unknown) => error instanceof ApiError && error.code === 'CUTOFF_PASSED';

const OPEN = ['ELIGIBLE', 'SCHEDULED', 'INELIGIBLE', 'DRAFT'];

export const FarmerToday: React.FC = () => {
  const { i18n } = useTranslation();
  const isKn = i18n.language === 'kn';
  const farmerId = useAuthStore((state) => state.user?.id);
  useMarketplaceEvents();

  const { data: crops = [], isLoading, error: cropsError, refetch } = useCrops();
  const listings = useFarmerListings(farmerId);
  const { data: threshold } = useFarmerThreshold(farmerId);
  const create = useCreateFarmerListing();
  const update = useUpdateFarmerListing();
  const remove = useDeleteFarmerListing();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<{ crop: Crop; editing: FarmerListing | null } | null>(null);
  const [adding, setAdding] = useState(false);
  const [problem, setProblem] = useState<unknown>(null);
  const [printed, setPrinted] = useState<FarmerListing | null>(null);

  const mine = useMemo(() => listings.data ?? [], [listings.data]);
  const listedKg = useMemo(() => {
    const kg = new Map<string, number>();
    for (const listing of mine) if (OPEN.includes(listing.status)) kg.set(listing.crop_id, (kg.get(listing.crop_id) ?? 0) + listing.est_kg);
    return kg;
  }, [mine]);

  // What this farmer grows comes first
  const shown = useMemo(() => {
    const grown = new Set(mine.map(({ crop_id }) => crop_id));
    const wanted = search.trim().toLowerCase();
    return crops
      .filter((crop) => !wanted || crop.name_en.toLowerCase().includes(wanted) || crop.name_kn.includes(wanted))
      .sort((a, b) => Number(grown.has(b.id)) - Number(grown.has(a.id)));
  }, [crops, mine, search]);

  const minimum = (cropId: string) => threshold?.crop_thresholds?.[cropId] || threshold?.default_min_kg || 20;
  const priceLabel = (crop: Crop) =>
    crop.price.high > 0
      ? `${crop.price_is_indicative ? (isKn ? 'ಸುಮಾರು ' : 'about ') : ''}${formatPaiseToRupees(unitPrice(crop))}/kg`
      : isKn ? 'ಬೆಲೆ ಬಂದಿಲ್ಲ' : 'no price yet';
  const priceOn = (crop: Crop, day: string) => {
    const out = crop.price.high > 0 && crop.price.date === day;
    const label = priceLabel(crop);
    return { out, label: out || crop.price.high === 0 || crop.price_is_indicative ? label : `${isKn ? 'ಸುಮಾರು' : 'about'} ${label}` };
  };
  const cropName = (listing: FarmerListing) =>
    (isKn ? listing.crop?.name_kn ?? listing.crop_name_kn : listing.crop?.name_en) ?? listing.crop_name ?? '';

  const openCrop = (crop: Crop, editing: FarmerListing | null = null) => {
    setProblem(null);
    remove.reset(); // an old message about another harvest
    setAdding(false);
    setOpen({ crop, editing });
  };
  /** The list closed, or the hour was changed in Settings, while this page was open */
  const noticeClosing = (error: unknown) => {
    if (!isClosed(error)) return;
    queryClient.invalidateQueries({ queryKey: ['closing_times'] });
    queryClient.invalidateQueries({ queryKey: ['farmer_listings'] });
  };
  const save = async (harvest: { est_kg: number; ready_by: string; listing_date: string }) => {
    if (!open) return;
    setProblem(null);
    try {
      setPrinted(open.editing
        ? await update.mutateAsync({ id: open.editing.id, data: harvest })
        : await create.mutateAsync({ farmer_id: farmerId, crop_id: open.crop.id, ...harvest }));
      setOpen(null);
    } catch (error) {
      noticeClosing(error);
      setProblem(error);
    }
  };

  const closes = useClosingTimes().listing;
  const days = openDays(hourOf(closes));
  const listClosed = isKn ? `ಈ ದಿನದ ಪಟ್ಟಿ ಹಿಂದಿನ ದಿನ ${sayTime(closes, true)}ಕ್ಕೆ ಮುಗಿದಿದೆ.` : `The list for this day closed at ${sayTime(closes, false)} the day before.`;
  const tooLate = `${listClosed} ${isKn ? 'ಈಗ ಬದಲಿಸಲು ಅಥವಾ ಹಿಂಪಡೆಯಲು ಆಗುವುದಿಲ್ಲ.' : 'This harvest can no longer be changed or taken back.'}`;
  const status = (listing: FarmerListing) =>
    listing.status === 'ELIGIBLE'
      ? { text: isKn ? 'ಖರೀದಿದಾರರಿಗೆ ಕಾಣುತ್ತಿದೆ' : 'Buyers can see it', tone: 'text-green-700 dark:text-green-400' }
      : listing.status === 'SCHEDULED'
        ? { text: isKn ? 'ಲಾರಿ ಬರುತ್ತದೆ' : 'The lorry is coming', tone: 'text-primary dark:text-primary-300' }
        : listing.status === 'COLLECTED'
          ? { text: isKn ? 'ತೆಗೆದುಕೊಂಡು ಹೋಗಿದ್ದೇವೆ' : 'Collected', tone: 'text-slate-600 dark:text-slate-300' }
          : { text: isKn ? `${listing.min_kg_applied} kg ಗಿಂತ ಕಡಿಮೆ` : `Under ${listing.min_kg_applied} kg`, tone: 'text-sign-700 dark:text-sign-400' };

  // The farmer's own list is above the crops on a phone. Arriving later, it would push them away under a finger
  if (listings.isLoading) return <CardSkeleton count={6} />;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2>{isKn ? 'ಏನು ಕಟಾವಿಗೆ ಸಿದ್ಧವಿದೆ?' : 'What is ready to cut?'}</h2>
        <p className="mt-1 text-lg text-slate-600 dark:text-slate-300">
          {hourInKarnataka() < hourOf(closes)
            ? isKn ? `${sayTime(closes, true)}ರೊಳಗೆ ಹೇಳಿ, ಲಾರಿ ನಾಳೆ ಬೆಳಿಗ್ಗೆ ಬರುತ್ತದೆ.` : `Tell us by ${sayTime(closes, false)} and the lorry comes tomorrow morning.`
            : isKn ? `ಈಗ ಪಟ್ಟಿ ಮಾಡಿದರೆ ಲಾರಿ ${dayLabel(days[0], true)} ಬರುತ್ತದೆ.` : `List it now and the lorry comes on ${dayLabel(days[0], false)}.`}
        </p>
      </div>
      {remove.error && <Notice tone="error">{isClosed(remove.error) ? tooLate : errorText(remove.error, 'This harvest could not be taken back.')}</Notice>}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start 2xl:grid-cols-[minmax(0,1fr)_420px] 2xl:gap-10">
        {(mine.length > 0 || listings.isError) && (
          <section className="lg:order-2">
            <h3 className="flex justify-between border-b-2 border-ink pb-2 text-lg font-semibold dark:border-slate-300">{isKn ? 'ನೀವು ಹೇಳಿದ್ದು' : 'What you listed'}</h3>
            {listings.isError ? (
              <ErrorState title={isKn ? 'ಪಟ್ಟಿ ತೆರೆಯಲಾಗಲಿಲ್ಲ' : 'Your list could not be loaded'} message="" onRetry={() => listings.refetch()} />
            ) : (
              <ul className="rise">
                {mine.map((listing) => {
                  const { text, tone } = status(listing);
                  const closed = new Date(listing.cutoff_at) < new Date();
                  const canChange = !closed && ['DRAFT', 'ELIGIBLE', 'INELIGIBLE'].includes(listing.status);
                  const crop = listing.crop ?? crops.find(({ id }) => id === listing.crop_id);
                  return (
                    <li key={listing.id} className="flex items-center gap-3 border-b border-slate-200 py-3 dark:border-slate-800">
                      <CropIcon cropId={listing.crop_id} name={listing.crop?.name_en ?? listing.crop_name} />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold">{cropName(listing)}, <span className="tabular-nums">{listing.est_kg} kg</span></p>
                        <p className="text-sm text-slate-600 dark:text-slate-300">{dayLabel(listing.listing_date, isKn)}{listing.ready_by && `, ${listing.ready_by}`}</p>
                        {listing.price_per_kg
                          ? <p className="text-sm tabular-nums">{formatPaiseToRupees(listing.price_per_kg)}/kg</p>
                          : listing.listing_date > getIstDateString(0) && <p className="text-sm">{isKn ? 'ಬೆಲೆ ಹಿಂದಿನ ದಿನ ಬರುತ್ತದೆ' : 'The price comes out the day before'}</p>}
                        <p className={`text-sm font-medium ${tone}`}>{text}</p>
                      </div>
                      {canChange && crop && (
                        <button type="button" onClick={() => openCrop(crop, listing)} aria-label={`${isKn ? 'ಬದಲಿಸಿ' : 'Change'} ${cropName(listing)}`} className="flex h-11 w-11 items-center justify-center rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800"><Pencil className="h-5 w-5" /></button>
                      )}
                      {canChange && (
                        <button type="button" disabled={remove.isPending} onClick={() => remove.mutate(listing.id, { onError: noticeClosing })} aria-label={`${isKn ? 'ತೆಗೆದುಹಾಕಿ' : 'Take back'} ${cropName(listing)}`} className="-ml-3 flex h-11 w-11 items-center justify-center rounded-lg text-red-700 hover:bg-red-50 disabled:opacity-40 dark:text-red-400 dark:hover:bg-red-950"><Trash2 className="h-5 w-5" /></button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}

        <section className="min-w-0">
          <div className="mb-4 flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={isKn ? 'ಬೆಳೆ ಹುಡುಕಿ' : 'Find a crop'}
                aria-label={isKn ? 'ಬೆಳೆ ಹುಡುಕಿ' : 'Find a crop'}
                className="h-12 w-full rounded-lg border border-slate-300 bg-white pl-11 pr-4 dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <Button variant="outline" size="lg" onClick={() => setAdding(true)} className="px-4"><Plus className="mr-1 h-5 w-5" />{isKn ? 'ಬೇರೆ ಬೆಳೆ' : 'Other crop'}</Button>
          </div>

          {isLoading ? (
            <CardSkeleton count={6} />
          ) : cropsError ? (
            <ErrorState title={isKn ? 'ಬೆಳೆಗಳ ಪಟ್ಟಿ ಬರಲಿಲ್ಲ' : 'The crops could not be loaded'} message={cropsError.message} onRetry={() => refetch()} />
          ) : shown.length === 0 ? (
            <EmptyState
              icon={<CropIcon size="lg" />}
              title={isKn ? `"${search}" ಪಟ್ಟಿಯಲ್ಲಿಲ್ಲ` : `"${search}" is not in the list`}
              description={isKn ? 'ನೀವೇ ಸೇರಿಸಬಹುದು.' : 'You can add it yourself.'}
              actionLabel={isKn ? 'ಬೆಳೆ ಸೇರಿಸಿ' : 'Add this crop'}
              onAction={() => setAdding(true)}
            />
          ) : (
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3 xl:grid-cols-5 2xl:grid-cols-6 2xl:gap-4">
              {shown.map((crop, index) => {
                const kg = listedKg.get(crop.id) ?? 0;
                return (
                  <li key={crop.id} style={{ '--i': index } as React.CSSProperties} className="touch-crop">
                    <button
                      type="button"
                      onClick={() => openCrop(crop)}
                      className={`flex h-full w-full flex-col transition-transform active:scale-95 items-center rounded-xl border-2 px-1.5 pb-3 pt-3 text-center sm:pb-4 sm:pt-4 text-ink ${kg > 0 ? 'border-ink bg-sign-400 hover:bg-sign-300' : 'border-transparent bg-white hover:border-ink dark:bg-slate-900 dark:text-white dark:hover:border-white'}`}
                    >
                      <StandingCrop cropId={crop.id} name={crop.name_en} className="w-full max-w-[5.25rem] sm:max-w-[7.5rem] 2xl:max-w-[9.5rem]" />
                      <span className="mt-2.5 text-[1.0625rem] font-semibold leading-tight 2xl:text-xl">{isKn ? crop.name_kn : crop.name_en}</span>
                      <span className="mt-0.5 text-sm leading-tight 2xl:text-base">{kg > 0 ? (isKn ? `${kg} kg ಹೇಳಿದ್ದೀರಿ` : `${kg} kg listed`) : priceLabel(crop)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {adding && <AddCropSheet crops={crops} startName={search.trim()} onReady={(crop) => openCrop(crop)} onClose={() => setAdding(false)} />}
      {open && (
        <HarvestSheet
          key={open.editing?.id ?? open.crop.id}
          crop={open.crop}
          editing={open.editing}
          minimum={minimum(open.crop.id)}
          priceOn={(day) => priceOn(open.crop, day)}
          days={days}
          saving={create.isPending || update.isPending}
          error={!problem ? null
            : !isClosed(problem) ? errorText(problem, 'Your harvest could not be listed. Please try again.')
              : open.editing ? tooLate : `${listClosed} ${isKn ? 'ಬೇರೆ ದಿನ ಆರಿಸಿ.' : 'Please choose a later day.'}`}
          onSave={save}
          onClose={() => setOpen(null)}
        />
      )}
      {printed && (
        <Sheet open onOpenChange={() => setPrinted(null)} side="bottom">
          <Slip
            className="mt-8"
            title={isKn ? 'ಪಟ್ಟಿಗೆ ಸೇರಿದೆ' : 'It is on the list'}
            rows={[
              { label: cropName(printed), value: `${printed.est_kg} kg`, strong: true },
              { label: isKn ? 'ಕ್ರೇಟ್' : 'Crates', value: `${isKn ? 'ಸುಮಾರು' : 'about'} ${Math.ceil(printed.est_kg / CRATE_KG)}` },
              { label: isKn ? 'ದಿನ' : 'Day', value: dayLabel(printed.listing_date, isKn) },
              ...(printed.ready_by ? [{ label: isKn ? 'ಸಿದ್ಧ' : 'Ready by', value: printed.ready_by }] : []),
            ]}
          >
            <p className="mt-2 border-t border-dashed border-slate-500 pt-2">
              {printed.status === 'INELIGIBLE'
                ? isKn ? `${printed.min_kg_applied} kg ಗಿಂತ ಕಡಿಮೆ ಇದೆ. ಅಕ್ಕಪಕ್ಕದ ರೈತರ ಜೊತೆ ಸೇರಿಸಲು ನೋಡುತ್ತೇವೆ.` : `This is under ${printed.min_kg_applied} kg. We try to join you with farms nearby.`
                : isKn ? 'ಖರೀದಿದಾರರು ಈಗ ನೋಡಬಹುದು. ಲಾರಿ ಹೊರಟಾಗ "ಪಿಕಪ್" ಪುಟದಲ್ಲಿ ಕಾಣುತ್ತದೆ.' : 'Buyers can see it now. When the lorry leaves, you can follow it under Pickup.'}
            </p>
          </Slip>
          <Button size="lg" onClick={() => setPrinted(null)} className="mt-4 w-full">{isKn ? 'ಸರಿ' : 'Done'}</Button>
        </Sheet>
      )}
    </div>
  );
};
