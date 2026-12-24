import React, { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useCropNames } from '../../features/catalog/hooks';
import { DeliveryItem } from '../../types';
import { inputClass, TextField } from '../forms/Field';
import { OtpInput } from '../forms/OtpInput';
import { Button } from '../ui/button';

export interface DeliveryReport {
  otp: string;
  items: { crop_id: string; received_kg: number; rejected_kg: number; reason?: string }[];
}

interface DeliveryFormProps {
  items: DeliveryItem[];
  /** The last code was refused */
  wrongCode?: boolean;
  saving?: boolean;
  onSubmit: (report: DeliveryReport) => void;
  onSkip: (reason: string) => void;
}

const loaded = (item: DeliveryItem) => item.confirmed_kg ?? item.qty_kg;
const round = (kg: number) => Math.round(kg * 100) / 100;

/** What the buyer accepted and returned, confirmed with the code on the buyer's screen. */
export const DeliveryForm: React.FC<DeliveryFormProps> = ({ items, wrongCode = false, saving = false, onSubmit, onSkip }) => {
  const { i18n, t } = useTranslation();
  const isKn = i18n.language === 'kn';
  const nameOf = useCropNames();
  const [returned, setReturned] = useState<Record<string, { kg: number; reason: string }>>({});
  const [otp, setOtp] = useState('');
  const [skipping, setSkipping] = useState(false);
  const [skipReason, setSkipReason] = useState('');

  const report = items.map((item) => {
    const { kg = 0, reason = '' } = returned[item.crop_id] ?? {};
    return {
      crop_id: item.crop_id,
      received_kg: round(loaded(item) - kg),
      rejected_kg: kg,
      reason: kg > 0 ? reason.trim() : undefined,
    };
  });
  const missingReason = report.some((line) => line.rejected_kg > 0 && !line.reason);
  const change = (cropId: string, part: Partial<{ kg: number; reason: string }>) =>
    setReturned((all) => ({ ...all, [cropId]: { ...(all[cropId] ?? { kg: 0, reason: '' }), ...part } }));

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
      <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
        <h3 className="font-black mb-1">{isKn ? 'ಬೆಳೆಗಳು' : 'Produce'}</h3>
        <p className="text-sm text-slate-500 mb-3">
          {isKn ? 'ಖರೀದಿದಾರರು ವಾಪಸ್ ಕೊಟ್ಟಿದ್ದರೆ ಮಾತ್ರ ತೂಕ ನಮೂದಿಸಿ.' : 'Enter a weight only if the buyer returns something.'}
        </p>
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {items.map((item, index) => {
            const line = returned[item.crop_id];
            return (
              <li key={item.crop_id} className="py-3 space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="font-bold">{nameOf(item)}</p>
                    <p className="text-sm text-slate-500">{isKn ? 'ಸ್ವೀಕಾರ' : 'Accepted'}: {report[index].received_kg} / {loaded(item)} kg</p>
                  </div>
                  <label className="flex items-center gap-2 text-sm font-bold text-slate-600 dark:text-slate-300">
                    {isKn ? 'ವಾಪಸ್' : 'Returned'}
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      max={loaded(item)}
                      step="0.1"
                      value={line?.kg || ''}
                      placeholder="0"
                      onChange={(event) =>
                        change(item.crop_id, { kg: Math.min(loaded(item), Math.max(0, Number(event.target.value))) })
                      }
                      className={`${inputClass} !w-24 text-center`}
                    />
                    kg
                  </label>
                </div>
                {line?.kg > 0 && (
                  <input
                    type="text"
                    maxLength={200}
                    value={line.reason}
                    placeholder={isKn ? 'ಕಾರಣ (ಉದಾ: ಹಾಳಾಗಿದೆ)' : 'Why was it returned? For example, damaged'}
                    aria-label={isKn ? 'ವಾಪಸ್ ಕಾರಣ' : 'Reason for return'}
                    onChange={(event) => change(item.crop_id, { reason: event.target.value })}
                    className={inputClass}
                  />
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div>
          <h3 className="font-black">{isKn ? 'ಡೆಲಿವರಿ ಕೋಡ್' : 'Delivery code'}</h3>
          <p className="text-sm text-slate-500">
            {isKn ? 'ಖರೀದಿದಾರರ ಆರ್ಡರ್ ಪುಟದಲ್ಲಿರುವ 4 ಅಂಕಿಯ ಕೋಡ್ ಕೇಳಿ.' : 'Ask the buyer for the 4-digit code on their order screen.'}
          </p>
        </div>
        <OtpInput value={otp} length={4} wrong={wrongCode} onChange={(value) => setOtp(value.replace(/\D/g, ''))} />
        <Button
          onClick={() => onSubmit({ otp, items: report })}
          disabled={otp.length !== 4 || missingReason || saving}
          size="xl"
          className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-black"
        >
          <CheckCircle2 className="h-6 w-6 mr-2" />
          {isKn ? 'ಡೆಲಿವರಿ ಖಚಿತಪಡಿಸಿ' : 'Confirm delivery'}
        </Button>
        {missingReason && (
          <p className="text-sm text-amber-700">{isKn ? 'ವಾಪಸ್ ಬಂದ ಬೆಳೆಗೆ ಕಾರಣ ಬರೆಯಿರಿ.' : 'Write a reason for each returned item.'}</p>
        )}
        {skipping ? (
          <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800">
            <TextField
              label={isKn ? 'ಏಕೆ ತಲುಪಿಸಲು ಆಗಲಿಲ್ಲ?' : 'Why could it not be delivered?'}
              value={skipReason}
              maxLength={200}
              onChange={setSkipReason}
            />
            <Button variant="destructive" disabled={skipReason.trim().length < 3 || saving} onClick={() => onSkip(skipReason.trim())} className="w-full font-bold">
              {t('driver.skipStop')}
            </Button>
          </div>
        ) : (
          <button type="button" onClick={() => setSkipping(true)} className="w-full min-h-[44px] text-sm font-bold text-slate-500 hover:text-red-600 underline underline-offset-4">
            {isKn ? 'ತಲುಪಿಸಲು ಆಗುತ್ತಿಲ್ಲವೇ?' : 'Cannot deliver?'}
          </button>
        )}
      </section>
    </div>
  );
};
