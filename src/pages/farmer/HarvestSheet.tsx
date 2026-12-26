import React, { useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Notice } from '../../components/common/Notice';
import { cropArt } from '../../components/crop/CropIcon';
import { inputClass } from '../../components/forms/Field';
import { CRATE_KG, CrateStack } from '../../components/scale/CrateStack';
import { Button } from '../../components/ui/button';
import { Sheet, SheetTitle } from '../../components/ui/sheet';
import { useClosingTimes } from '../../features/pricing/hooks';
import { sayTime } from '../../lib/closing';
import { Crop, FarmerListing } from '../../types';
import { choice, dayLabel } from './harvest';

/** The lorry sets out at 4:30 am. A farm ready after 6 would make the kitchens wait past 11:30. */
const READY_TIMES = ['05:00 AM', '05:30 AM', '06:00 AM'];

interface HarvestSheetProps {
  crop: Crop;
  editing: FarmerListing | null;
  /** Kilograms from which the lorry comes to this farmer for this crop */
  minimum: number;
  /** The price of the crop for a day, and whether it is the published one for that very day */
  priceOn: (day: string) => { label: string; out: boolean };
  /** The first days that can still be listed, as 2026-01-31 */
  days: string[];
  saving: boolean;
  error: string | null;
  onSave: (harvest: { est_kg: number; ready_by: string; listing_date: string }) => void;
  onClose: () => void;
}

/** How much of one crop is ready: counted in crates, the way it stands on the field. */
export const HarvestSheet: React.FC<HarvestSheetProps> = ({ crop, editing, minimum, priceOn, days, saving, error, onSave, onClose }) => {
  const isKn = useTranslation().i18n.language === 'kn';
  const closes = sayTime(useClosingTimes().listing, isKn);
  const [kg, setKg] = useState(editing?.est_kg ?? Math.max(CRATE_KG * 2, minimum));
  const [date, setDate] = useState(editing?.listing_date ?? days[0]);
  const [time, setTime] = useState((editing?.ready_by || '05:00 AM').toUpperCase());
  const [otherDay, setOtherDay] = useState(false);
  const crates = Math.ceil(kg / CRATE_KG);
  const price = priceOn(date);
  const step = (by: number) => setKg(Math.max(0, (by > 0 ? Math.floor(kg / CRATE_KG) : crates) * CRATE_KG + by * CRATE_KG));
  const round = 'flex h-16 w-16 shrink-0 items-center justify-center rounded-full border-[3px] border-ink bg-white text-ink hover:bg-slate-100 disabled:opacity-40';

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()} side="bottom">
      <div className="flex items-baseline justify-between gap-3 pr-10">
        <SheetTitle className="lettered text-[1.75rem] leading-tight">{isKn ? crop.name_kn : crop.name_en}</SheetTitle>
        <span className="font-semibold">{price.label}</span>
      </div>

      <div className="-mx-5 mt-3 bg-sign-400 px-5 pb-5 pt-4 text-ink sm:-mx-6 sm:px-6">
        <CrateStack kg={kg} crop={cropArt(crop.name_en, crop.id)} className="mx-auto h-40 max-w-[17rem]" />
        <div className="mt-4 flex items-center justify-between gap-3">
          <button type="button" onClick={() => step(-1)} disabled={kg <= 0} aria-label={isKn ? 'ಒಂದು ಕ್ರೇಟ್ ಕಡಿಮೆ' : 'One crate less'} className={round}><Minus className="h-7 w-7" strokeWidth={3} /></button>
          <p className="text-center">
            <span key={crates} className="tick-up text-4xl font-bold tabular-nums">{crates}</span>
            <span className="block font-medium">{isKn ? 'ಕ್ರೇಟ್' : crates === 1 ? 'crate' : 'crates'}</span>
          </p>
          <button type="button" onClick={() => step(1)} aria-label={isKn ? 'ಒಂದು ಕ್ರೇಟ್ ಹೆಚ್ಚು' : 'One crate more'} className={round}><Plus className="h-7 w-7" strokeWidth={3} /></button>
        </div>
        <label className="mt-4 flex items-center justify-between gap-3 border-t-2 border-ink/80 pt-3">
          <span className="font-medium">{isKn ? 'ನಿಖರ ತೂಕ ಗೊತ್ತಿದ್ದರೆ ಬರೆಯಿರಿ' : 'Know the exact weight? Type it'}</span>
          <span className="flex items-center gap-1.5 text-xl font-bold">
            <input
              type="number"
              inputMode="decimal"
              min={1}
              max={10000}
              value={kg || ''}
              onChange={(event) => setKg(Math.min(10000, Math.max(0, Number(event.target.value))))}
              className="h-12 w-24 rounded-lg border-2 border-ink bg-white px-2 text-right tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
            />
            kg
          </span>
        </label>
      </div>

      <div className="mt-4 space-y-4">
        <fieldset disabled={!!editing} className="disabled:opacity-60">
          <legend className="mb-1.5 font-semibold">{isKn ? 'ಯಾವ ದಿನ ಬರಬೇಕು?' : 'Which day should the lorry come?'}</legend>
          <div className="flex flex-wrap gap-2">
            {days.map((day) => (
              <button key={day} type="button" aria-pressed={!otherDay && date === day} onClick={() => { setDate(day); setOtherDay(false); }} className={choice(!otherDay && date === day)}>
                {dayLabel(day, isKn)}
              </button>
            ))}
            {otherDay
              ? <input type="date" min={days[0]} value={date} onChange={(event) => setDate(event.target.value)} aria-label={isKn ? 'ದಿನಾಂಕ' : 'Date'} className={`${inputClass} !w-44`} />
              : <button type="button" onClick={() => setOtherDay(true)} className={choice(!days.includes(date))}>{days.includes(date) ? (isKn ? 'ಬೇರೆ ದಿನ' : 'Another day') : dayLabel(date, isKn)}</button>}
          </div>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
            {price.out
              ? isKn ? `ಈ ದಿನದ ಬೆಲೆ ಬಂದಿದೆ. ಹಿಂದಿನ ದಿನ ${closes}ರ ನಂತರ ಅದು ಹೆಚ್ಚಾಗಬಹುದು, ಕಡಿಮೆ ಆಗುವುದಿಲ್ಲ.` : `The price for this day is out. After ${closes} the day before, it can go up but not down.`
              : isKn ? `ಈ ದಿನದ ಬೆಲೆ ಹಿಂದಿನ ದಿನ ಬರುತ್ತದೆ. ಒಪ್ಪಿಗೆಯಾಗದಿದ್ದರೆ ಆ ದಿನ ${closes}ರೊಳಗೆ ಬೆಳೆಯನ್ನು ಹಿಂಪಡೆಯಬಹುದು.` : `The price for this day comes out the day before. If it does not suit you, take the harvest back by ${closes} that day.`}
          </p>
        </fieldset>
        <label className="flex items-center justify-between gap-3">
          <span className="font-semibold">{isKn ? 'ಎಷ್ಟು ಗಂಟೆಗೆ ಸಿದ್ಧ?' : 'Ready by'}</span>
          <select value={time} onChange={(event) => setTime(event.target.value)} className={`${inputClass} !w-36`}>
            {[...new Set([...READY_TIMES, time])].sort().map((option) => <option key={option}>{option}</option>)}
          </select>
        </label>
        <p className="!mt-1.5 text-sm text-slate-600 dark:text-slate-300">
          {isKn ? 'ಲಾರಿ ಬೆಳಗಿನ ಜಾವ 4:30ಕ್ಕೆ ಹೊರಡುತ್ತದೆ. ಸಾಧ್ಯವಾದರೆ ಹಿಂದಿನ ಸಂಜೆಯೇ ಕ್ರೇಟ್ ತುಂಬಿಡಿ.' : 'The lorry sets out at 4:30 am. If you can, fill the crates the evening before.'}
        </p>

        {kg > 0 && kg < minimum && (
          <Notice tone="warning">
            {isKn
              ? `${minimum} kg ಇದ್ದರೆ ಲಾರಿ ಖಂಡಿತ ಬರುತ್ತದೆ. ಕಡಿಮೆ ಇದ್ದರೆ ಅಕ್ಕಪಕ್ಕದ ರೈತರ ಜೊತೆ ಸೇರಿಸಿ ನೋಡುತ್ತೇವೆ.`
              : `The lorry comes from ${minimum} kg. With less, we try to join you with farms nearby.`}
          </Notice>
        )}
        {error && <Notice tone="error">{error}</Notice>}

        <Button size="xl" disabled={kg <= 0 || !date || saving} onClick={() => onSave({ est_kg: kg, ready_by: time, listing_date: date })} className="w-full">
          {saving
            ? isKn ? 'ಕಳುಹಿಸಲಾಗುತ್ತಿದೆ…' : 'Sending…'
            : editing
              ? isKn ? `${kg} kg ಎಂದು ಬದಲಿಸಿ` : `Change to ${kg} kg`
              : isKn ? `${kg} kg ಪಟ್ಟಿಗೆ ಸೇರಿಸಿ` : `List ${kg} kg`}
        </Button>
      </div>
    </Sheet>
  );
};
