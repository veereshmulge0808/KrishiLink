import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Notice } from '../../components/common/Notice';
import { TextField } from '../../components/forms/Field';
import { Button } from '../../components/ui/button';
import { Sheet, SheetDescription, SheetTitle } from '../../components/ui/sheet';
import { useCreateCrop } from '../../features/catalog/hooks';
import { Crop } from '../../types';
import { choice, errorText } from './harvest';

const CATEGORIES: { id: Crop['category']; en: string; kn: string }[] = [
  { id: 'fruit_veg', en: 'Fruit vegetable', kn: 'ಹಣ್ಣು-ತರಕಾರಿ' },
  { id: 'roots', en: 'Root', kn: 'ಗೆಡ್ಡೆ-ಗೆಣಸು' },
  { id: 'leafy', en: 'Leafy green', kn: 'ಸೊಪ್ಪು' },
  { id: 'gourds', en: 'Gourd', kn: 'ಬಳ್ಳಿ ತರಕಾರಿ' },
  { id: 'herbs', en: 'Herb', kn: 'ಮಸಾಲೆ ಸೊಪ್ಪು' },
];

interface AddCropSheetProps {
  /** Every crop there is, so the same one is not added twice */
  crops: Crop[];
  startName: string;
  /** Goes on to the crates of this crop */
  onReady: (crop: Crop) => void;
  onClose: () => void;
}

export const AddCropSheet: React.FC<AddCropSheetProps> = ({ crops, startName, onReady, onClose }) => {
  const isKn = useTranslation().i18n.language === 'kn';
  const create = useCreateCrop();
  const [nameEn, setNameEn] = useState(startName);
  const [nameKn, setNameKn] = useState('');
  const [category, setCategory] = useState<Crop['category']>('fruit_veg');
  const [low, setLow] = useState('');
  const [high, setHigh] = useState('');
  const [organic, setOrganic] = useState(false);
  const [problem, setProblem] = useState('');

  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const existing = crops.find((crop) => same(crop.name_en, nameEn));

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (existing) return onReady(existing);
    const hasPrice = !!low || !!high;
    if (hasPrice && !(Number(low) > 0 && Number(high) >= Number(low))) {
      return setProblem(isKn ? 'ಎರಡೂ ಬೆಲೆ ಬರೆಯಿರಿ. ಎರಡನೆಯದು ಮೊದಲನೆಯದಕ್ಕಿಂತ ಹೆಚ್ಚಿರಬೇಕು.' : 'Write both prices, the second one at least as high as the first.');
    }
    try {
      onReady(await create.mutateAsync({
        name_en: nameEn.trim(),
        name_kn: nameKn.trim() || undefined,
        category,
        is_organic: organic,
        price_low: hasPrice ? Number(low) : undefined,
        price_high: hasPrice ? Number(high) : undefined,
      }));
    } catch (error) {
      setProblem(errorText(error, 'The crop could not be added. Please try again.'));
    }
  };

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()} side="bottom">
      <form onSubmit={save} className="space-y-4">
        <div className="pr-10">
          <SheetTitle className="lettered text-[1.75rem] leading-tight">{isKn ? 'ಬೇರೆ ಬೆಳೆ' : 'A crop that is not in the list'}</SheetTitle>
          <SheetDescription>{isKn ? 'ಮೊದಲು ಹೆಸರು, ನಂತರ ಎಷ್ಟು ಕ್ರೇಟ್ ಎಂದು ಹೇಳಿ.' : 'Name it first. Then you count the crates.'}</SheetDescription>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label={isKn ? 'ಇಂಗ್ಲಿಷ್ ಹೆಸರು' : 'Name in English'} required minLength={2} value={nameEn} onChange={setNameEn} />
          <TextField label={isKn ? 'ಕನ್ನಡ ಹೆಸರು (ಬೇಕಿದ್ದರೆ)' : 'Name in Kannada, if you know it'} value={nameKn} onChange={setNameKn} />
        </div>
        {existing ? (
          <Notice tone="info">{isKn ? `${existing.name_kn} ಈಗಾಗಲೇ ಪಟ್ಟಿಯಲ್ಲಿದೆ.` : `${existing.name_en} is already in the list.`}</Notice>
        ) : (
          <>
            <fieldset>
              <legend className="mb-1.5 font-semibold">{isKn ? 'ಯಾವ ಬಗೆ?' : 'What kind is it?'}</legend>
              <div className="flex flex-wrap gap-2">
                {CATEGORIES.map(({ id, en, kn }) => (
                  <button key={id} type="button" aria-pressed={category === id} onClick={() => setCategory(id)} className={choice(category === id)}>{isKn ? kn : en}</button>
                ))}
              </div>
            </fieldset>
            <div className="grid grid-cols-2 gap-3">
              <TextField label={isKn ? 'ಬೆಲೆ ಇಷ್ಟರಿಂದ (₹/kg)' : 'Usual price from (₹/kg)'} type="number" min={1} value={low} onChange={setLow} />
              <TextField label={isKn ? 'ಇಷ್ಟರವರೆಗೆ (₹/kg)' : 'up to (₹/kg)'} type="number" min={1} value={high} onChange={setHigh} />
              <p className="col-span-2 text-sm text-slate-500">{isKn ? 'ನಮ್ಮ ತಂಡ ಬೆಲೆ ನಿಗದಿ ಮಾಡಿದ ನಂತರ ಖರೀದಿದಾರರು ಆರ್ಡರ್ ಮಾಡಬಹುದು.' : 'Our team sets the final price. Buyers can order after that.'}</p>
            </div>
            <label className="flex min-h-[44px] items-center gap-3">
              <input type="checkbox" checked={organic} onChange={(event) => setOrganic(event.target.checked)} className="h-6 w-6 accent-primary" />
              {isKn ? 'ಸಾವಯವ ಬೆಳೆ' : 'Grown organically'}
            </label>
          </>
        )}
        {problem && <Notice tone="error">{problem}</Notice>}
        <Button type="submit" size="xl" disabled={create.isPending || nameEn.trim().length < 2} className="w-full">{isKn ? 'ಮುಂದೆ: ಕ್ರೇಟ್ ಎಣಿಸಿ' : 'Next: count the crates'}</Button>
      </form>
    </Sheet>
  );
};
