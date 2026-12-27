import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check, Clock } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Crop, Grade } from '../../types';
import { CropIcon } from '../crop/CropIcon';
import { KgInput } from '../forms/KgInput';
import { dialMax, WeighDial } from '../scale/WeighDial';
import { Button } from '../ui/button';

interface ReceiptFormProps {
  /** Crops that may be recorded at this stop. Live stops always have exactly one. */
  crops: Crop[];
  expectedKg?: number;
  vehicleCapacityKg?: number;
  loadedKg?: number;
  arrivedAt?: string;
  /** How long to wait for an absent farmer */
  waitMinutes?: number;
  saving?: boolean;
  onSubmit: (line: { crop_id: string; kg_received: number; grade: Grade }) => void;
  onSkip: (reason: string) => void;
}

/** The measured weight and grade of one farmer's crop. */
export const ReceiptForm: React.FC<ReceiptFormProps> = ({
  crops, expectedKg, vehicleCapacityKg, loadedKg = 0, arrivedAt, waitMinutes = 10, saving = false, onSubmit, onSkip,
}) => {
  const { t, i18n } = useTranslation();
  const isKn = i18n.language === 'kn';
  const [cropId, setCropId] = useState(crops[0]?.id ?? '');
  const [kg, setKg] = useState(0);
  const [grade, setGrade] = useState<Grade>('A');
  const [confirmed, setConfirmed] = useState(false);
  const [absentSince, setAbsentSince] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (absentSince === null) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [absentSince]);

  const secondsLeft = absentSince === null ? 0 : Math.max(0, Math.ceil((absentSince + waitMinutes * 60_000 - now) / 1000));
  const total = loadedKg + kg;
  const overloaded = !!vehicleCapacityKg && total > vehicleCapacityKg;
  const changeKg = (value: number) => {
    setKg(value);
    setConfirmed(false); // the farmer has to agree to the new weight
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-8 lg:items-start">
      <div className="space-y-4">
        {crops.length > 1 ? (
          <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-4 gap-2" role="radiogroup" aria-label={isKn ? 'ಬೆಳೆ' : 'Crop'}>
            {crops.map((crop) => (
              <button
                key={crop.id}
                type="button"
                role="radio"
                aria-checked={crop.id === cropId}
                onClick={() => setCropId(crop.id)}
                className={`flex flex-col items-center p-2 rounded-xl border bg-white dark:bg-slate-900 ${
                  crop.id === cropId ? 'border-ink bg-sign-100 ring-1 ring-ink' : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <CropIcon cropId={crop.id} name={crop.name_en} size="md" />
                <span className="text-xs font-bold mt-1 line-clamp-1">{isKn ? crop.name_kn : crop.name_en}</span>
              </button>
            ))}
          </div>
        ) : crops[0] && (
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center gap-3">
            <CropIcon cropId={crops[0].id} name={crops[0].name_en} size="lg" />
            <div>
              <p className="text-lg font-black">{isKn ? crops[0].name_kn : crops[0].name_en}</p>
              {expectedKg ? <p className="text-sm text-slate-500">{isKn ? 'ರೈತರು ಹೇಳಿದ್ದು' : 'Farmer expected'} {expectedKg} kg</p> : null}
            </div>
          </div>
        )}

        <div className="rounded-2xl bg-sign-400 p-4 text-ink">
          <p className="mb-2 text-center text-lg font-semibold">{isKn ? 'ತಕ್ಕಡಿ ತೋರಿಸಿದ ತೂಕ' : 'Weight shown on the scale'}</p>
          <WeighDial kg={kg} max={dialMax(Math.max(kg, expectedKg ?? 0))} className="mx-auto mb-4 block w-full max-w-[250px]" />
          <KgInput value={kg} onChange={changeKg} />
        </div>
      </div>

      <div className="space-y-4">
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
          <p className="text-sm font-bold text-slate-600 dark:text-slate-300 mb-2">{isKn ? 'ಗುಣಮಟ್ಟ' : 'Grade'}</p>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={isKn ? 'ಗುಣಮಟ್ಟ' : 'Grade'}>
            {([['A', isKn ? 'ಉತ್ತಮ' : 'Good'], ['B', isKn ? 'ಸಾಧಾರಣ' : 'Usable']] as const).map(([value, meaning]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={grade === value}
                onClick={() => setGrade(value)}
                className={`min-h-[52px] rounded-xl border font-black ${
                  grade === value
                    ? 'bg-slate-900 border-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-200'
                }`}
              >
                {value} <span className="font-semibold text-sm opacity-80">· {meaning}</span>
              </button>
            ))}
          </div>
        </div>

        {vehicleCapacityKg ? (
          <p className={`text-sm font-bold ${overloaded ? 'text-red-600' : 'text-slate-600 dark:text-slate-300'}`}>
            {t('driver.capacityBar', { current: Math.round(total * 10) / 10, max: vehicleCapacityKg })}
          </p>
        ) : null}

        <label className={`p-4 rounded-2xl border-2 cursor-pointer flex items-center gap-3 ${
          confirmed ? 'border-green-600 bg-green-50 dark:bg-green-950/50' : 'border-slate-300 bg-white dark:bg-slate-900 dark:border-slate-700'
        }`}>
          <input
            type="checkbox"
            checked={confirmed}
            disabled={kg <= 0}
            onChange={(event) => setConfirmed(event.target.checked)}
            className="h-6 w-6 accent-green-600 shrink-0"
          />
          <span>
            <span className="block font-bold">{t('driver.farmerConfirmTap')}</span>
            <span className="block text-sm text-slate-500">{isKn ? 'ರೈತರು ತೂಕ ನೋಡಿ ಒಪ್ಪಿದ್ದಾರೆ' : 'The farmer saw the scale and agrees'}</span>
          </span>
        </label>

        <Button
          onClick={() => onSubmit({ crop_id: cropId, kg_received: kg, grade })}
          disabled={!confirmed || kg <= 0 || !cropId || overloaded || saving}
          size="xl"
          className="w-full font-bold"
        >
          <Check className="h-6 w-6 mr-2" />
          {t('driver.saveReceipt')} ({kg} kg)
        </Button>

        {absentSince === null ? (
          <button
            type="button"
            onClick={() => {
              const arrived = arrivedAt ? Date.parse(/Z|[+-]\d\d:\d\d$/.test(arrivedAt) ? arrivedAt : `${arrivedAt}Z`) : NaN;
              setAbsentSince(Number.isNaN(arrived) ? Date.now() : arrived);
              setNow(Date.now());
            }}
            className="w-full min-h-[44px] text-sm font-bold text-slate-500 hover:text-red-600 underline underline-offset-4"
          >
            {t('driver.farmerUnavailable')}?
          </button>
        ) : (
          <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 space-y-3">
            <p className="flex items-start gap-2 text-amber-900 dark:text-amber-200 font-bold text-sm">
              <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
              {t('driver.farmerWaitNotice', { count: waitMinutes })}
            </p>
            {secondsLeft > 0 && (
              <p className="flex items-center gap-2 text-sm font-bold text-amber-800 dark:text-amber-300">
                <Clock className="h-4 w-4" />
                {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}
              </p>
            )}
            <Button
              variant="destructive"
              disabled={secondsLeft > 0 || saving}
              onClick={() => onSkip('Farmer was not available')}
              className="w-full font-bold"
            >
              {t('driver.skipStop')}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
};
