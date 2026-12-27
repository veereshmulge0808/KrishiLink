import React, { useState } from 'react';
import { cropName, type Text, useSay } from '../../i18n/say';
import { CropIcon } from '../crop/CropIcon';
import { Hub, Crop, StockStatus, HubType } from '../../types';
import { StockStatusButtons } from './StockStatusButtons';
import { StockSuggestionChip } from './StockSuggestionChip';
import { Sheet, SheetHeader, SheetTitle, SheetDescription } from '../ui/sheet';
import { Button } from '../ui/button';
import { ArrowRight, Send, Filter, CheckCircle2 } from 'lucide-react';
import { Notice } from '../common/Notice';
import { useCreateTransfer, useDonorHubs } from '../../features/transfers/hooks';
import { useTranslation } from 'react-i18next';
import { calculateDistanceKm } from '../../lib/geo';

const HUB_KINDS: Record<'all' | HubType, Text> = { all: 'All', main: 'Main', village: 'Village', city: 'City' };

interface HubStockMatrixProps {
  /** The hubs of the table */
  hubs: Hub[];
  /** Every hub, to find one that can send stock */
  allHubs: Hub[];
  crops: Crop[];
  matrix: Record<string, Record<string, { status: StockStatus; suggested: StockStatus; set_by: string; set_at: string; exact_kg?: number }>>;
  onUpdateStatus: (hubId: string, cropId: string, status: StockStatus) => void;
}

export const HubStockMatrix: React.FC<HubStockMatrixProps> = ({
  hubs,
  allHubs,
  crops,
  matrix,
  onUpdateStatus,
}) => {
  const say = useSay();
  const { t, i18n } = useTranslation();
  const isKn = i18n.language === 'kn';

  const [hubTypeFilter, setHubTypeFilter] = useState<'all' | 'main' | 'village' | 'city'>('all');
  const [cropCategoryFilter, setCropCategoryFilter] = useState<string>('all');

  // Request stock side panel state
  const [selectedCell, setSelectedCell] = useState<{
    hub: Hub;
    crop: Crop;
    currentStatus: StockStatus;
  } | null>(null);
  const [chosenDonorId, setChosenDonorId] = useState('');
  const [requestKg, setRequestKg] = useState('200');
  const donors = useDonorHubs(selectedCell?.hub.id, selectedCell?.crop.id);
  const request = useCreateTransfer();

  const filteredHubs = hubs.filter(
    (h) => hubTypeFilter === 'all' || h.type === hubTypeFilter
  );
  const filteredCrops = crops.filter(
    (c) => cropCategoryFilter === 'all' || c.category === cropCategoryFilter
  );

  // The hubs that can send this crop, the nearest first
  const donorCandidates = (donors.data ?? [])
    .flatMap(({ hub_id, kg }) => {
      const hub = allHubs.find(({ id }) => id === hub_id);
      if (!hub || !selectedCell) return [];
      const distanceKm = Math.round(calculateDistanceKm(selectedCell.hub.location, hub.location) * 10) / 10;
      return [{ hub, kg, distanceKm, etaHours: Math.round((distanceKm / 35) * 10) / 10 }];
    })
    .sort((a, b) => a.distanceKm - b.distanceKm);
  const donorId = donorCandidates.some(({ hub }) => hub.id === chosenDonorId) ? chosenDonorId : donorCandidates[0]?.hub.id;

  const openRequest = (hub: Hub, crop: Crop, status: StockStatus) => {
    request.reset();
    setChosenDonorId('');
    setSelectedCell({ hub, crop, currentStatus: status });
  };

  const sendRequest = (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedCell || !donorId) return;
    request.mutate({ from_hub_id: donorId, to_hub_id: selectedCell.hub.id, crop_id: selectedCell.crop.id, requested_kg: Number(requestKg) });
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Filters Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-3 rounded-2xl border border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <Filter className="h-4 w-4 text-slate-500" />
          <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
            {say('Filters:')}
          </span>
          <div className="flex gap-1">
            {(['all', 'main', 'village', 'city'] as const).map((type) => (
              <button
                key={type}
                onClick={() => setHubTypeFilter(type)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold capitalize transition-all ${
                  hubTypeFilter === type
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400'
                }`}
              >
                {say(HUB_KINDS[type])}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={cropCategoryFilter}
            onChange={(e) => setCropCategoryFilter(e.target.value)}
            aria-label={say('All Crop Categories')}
            className="text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 font-medium text-slate-700 dark:text-slate-200"
          >
            <option value="all">{say('All Crop Categories')}</option>
            <option value="fruit_veg">{say('Fruit Vegetables')}</option>
            <option value="roots">{say('Roots & Tubers')}</option>
            <option value="leafy">{say('Leafy Greens')}</option>
            <option value="gourds">{say('Gourds')}</option>
            <option value="herbs">{say('Herbs')}</option>
          </select>
        </div>
      </div>

      {/* Stock Matrix Table */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-bold text-slate-600 dark:border-slate-800 dark:bg-slate-800/80 dark:text-slate-300 sticky top-0 z-10 backdrop-blur-sm">
              <th className="p-3.5 min-w-[200px] sticky left-0 bg-slate-50 dark:bg-slate-800 z-20">
                {say('Logistics Hub')}
              </th>
              {filteredCrops.map((crop) => (
                <th key={crop.id} className="p-3 min-w-[150px] text-center">
                  <div className="flex flex-col items-center">
                    <CropIcon cropId={crop.id} name={crop.name_en} size="sm" />
                    <span className="font-semibold text-slate-900 dark:text-white line-clamp-1">
                      {isKn ? crop.name_kn : crop.name_en}
                    </span>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredHubs.map((hub) => (
              <tr key={hub.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/50">
                {/* Hub name column */}
                <td className="p-3.5 sticky left-0 bg-white dark:bg-slate-900 font-semibold text-slate-900 dark:text-slate-100 z-10 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.05)]">
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${
                        hub.type === 'main'
                          ? 'bg-amber-400'
                          : hub.type === 'village'
                          ? 'bg-emerald-600'
                          : 'bg-blue-600'
                      }`}
                    />
                    <div>
                      <p className="text-sm font-bold leading-tight">{hub.name}</p>
                      <p className="text-xs text-slate-400 capitalize font-normal">
                        {say(`${hub.type} hub`)} · {hub.capacity_kg.toLocaleString()} kg
                      </p>
                    </div>
                  </div>
                </td>

                {/* Crop status cells */}
                {filteredCrops.map((crop) => {
                  const cell = matrix[hub.id]?.[crop.id];
                  if (!cell) return <td key={crop.id} className="p-2.5 text-center text-xs text-slate-500">{say('Not recorded')}</td>;

                  const isLowOrOut = cell.status === 'LOW' || cell.status === 'OUT';

                  return (
                    <td
                      key={crop.id}
                      className="p-2.5 text-center align-middle"
                    >
                      <div className="flex flex-col items-center gap-1">
                        <StockStatusButtons
                          value={cell.status}
                          suggested={cell.suggested}
                          size="sm"
                          onChange={(newStatus) => onUpdateStatus(hub.id, crop.id, newStatus)}
                        />
                        <div className="flex items-center gap-1">
                          <StockSuggestionChip
                            suggested={cell.suggested}
                            current={cell.status}
                          />
                          {isLowOrOut && (
                            <button
                              type="button"
                              onClick={() => openRequest(hub, crop, cell.status)}
                              className="text-xs font-bold text-blue-600 hover:text-blue-800 hover:underline inline-flex items-center gap-0.5 dark:text-blue-400"
                            >
                              {say('Request')} <ArrowRight className="h-2.5 w-2.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Stock Request Side Sheet */}
      <Sheet
        open={!!selectedCell}
        onOpenChange={(open) => !open && setSelectedCell(null)}
        side="right"
      >
        {selectedCell && (
          <form onSubmit={sendRequest} className="flex flex-col h-full justify-between">
            <div>
              <SheetHeader>
                <SheetTitle className="flex items-center gap-2">
                  <CropIcon cropId={selectedCell.crop.id} name={selectedCell.crop.name_en} size="sm" />
                  <span>{t('stock.requestStockTitle')}</span>
                </SheetTitle>
                <SheetDescription>
                  {say('Ask a hub that has enough to send stock to')} <strong>{selectedCell.hub.name}</strong>.
                </SheetDescription>
              </SheetHeader>

              {request.isSuccess ? (
                <div className="p-8 text-center flex flex-col items-center justify-center">
                  <CheckCircle2 className="h-16 w-16 text-emerald-600 mb-2 animate-bounce" />
                  <h4 className="text-lg font-bold text-slate-900 dark:text-white">{say('Transfer Requested!')}</h4>
                  <p className="text-sm text-slate-500 mt-1">
                    {say('{kg} kg of {crop}. You can follow it under Transfers.', { kg: request.data.requested_kg, crop: cropName(selectedCell.crop) })}
                  </p>
                </div>
              ) : (
                <div className="space-y-5 mt-4">
                  <div>
                    <label className="text-xs font-bold text-slate-500 block mb-2">
                      {say('Crop & Destination Hub')}
                    </label>
                    <div className="p-3 bg-slate-50 dark:bg-slate-800 rounded-xl flex items-center justify-between">
                      <span className="font-bold text-slate-900 dark:text-white">
                        {isKn ? selectedCell.crop.name_kn : selectedCell.crop.name_en}
                      </span>
                      <span className="text-xs px-2 py-1 rounded bg-amber-100 text-amber-800 font-bold">
                        {say('Now')}: {t(`stock.${selectedCell.currentStatus}`)}
                      </span>
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-500 block mb-2">
                      {say('Select Donor Hub (Sorted by Distance)')}
                    </label>
                    {donors.error ? (
                      <Notice tone="error">{donors.error.message}</Notice>
                    ) : donors.isLoading ? (
                      <p className="p-3 text-sm text-slate-500">{t('common.loading')}</p>
                    ) : donorCandidates.length === 0 ? (
                      <Notice tone="warning">{say('No other hub has enough of this crop right now.')}</Notice>
                    ) : (
                      <div className="space-y-2">
                        {donorCandidates.map(({ hub: donor, kg, distanceKm, etaHours }) => (
                          <button
                            key={donor.id}
                            type="button"
                            aria-pressed={donorId === donor.id}
                            onClick={() => setChosenDonorId(donor.id)}
                            className={`w-full text-left p-3 rounded-xl border transition-all flex items-center justify-between gap-3 ${
                              donorId === donor.id
                                ? 'border-primary bg-primary-50 dark:bg-emerald-950/40 ring-1 ring-primary'
                                : 'border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800'
                            }`}
                          >
                            <div>
                              <p className="font-bold text-sm text-slate-900 dark:text-white">
                                {donor.name}
                              </p>
                              <p className="text-xs text-slate-500">
                                {say('{km} km away, about {n} h on the road', { km: distanceKm, n: etaHours })}
                              </p>
                            </div>
                            <span className="shrink-0 text-xs px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                              {kg > 0 ? `${kg.toLocaleString('en-IN')} kg` : say('Enough')}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <label htmlFor="request-kg" className="text-xs font-bold text-slate-500 block mb-2">
                      {say('Quantity to Request (kg)')}
                    </label>
                    <div className="flex items-center gap-3">
                      <input
                        id="request-kg"
                        type="number"
                        required
                        min={1}
                        max={100000}
                        value={requestKg}
                        onChange={(e) => setRequestKg(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 px-4 py-2.5 font-bold text-slate-900 dark:bg-slate-800 dark:border-slate-700 dark:text-white"
                      />
                      <span className="font-semibold text-slate-500">kg</span>
                    </div>
                  </div>
                  {request.error && <Notice tone="error">{request.error.message}</Notice>}
                </div>
              )}
            </div>

            {request.isSuccess ? (
              <Button type="button" size="lg" onClick={() => setSelectedCell(null)} className="w-full">{say('Close')}</Button>
            ) : (
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 mt-6">
                <Button
                  type="submit"
                  disabled={!donorId || request.isPending}
                  className="w-full py-3 h-12 flex items-center justify-center gap-2 font-bold"
                >
                  <Send className="h-4 w-4" />
                  <span>{t('stock.createRequest')}</span>
                </Button>
              </div>
            )}
          </form>
        )}
      </Sheet>
    </div>
  );
};
