import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useFarmerThreshold, useUpdateFarmerThreshold } from '../../features/listings/hooks';
import { useCrops } from '../../features/catalog/hooks';
import { CropIcon } from '../../components/crop/CropIcon';
import { inputClass } from '../../components/forms/Field';
import { KgInput } from '../../components/forms/KgInput';
import { ErrorState } from '../../components/common/ErrorState';
import { Notice } from '../../components/common/Notice';
import { CardSkeleton } from '../../components/common/Skeletons';
import { Button } from '../../components/ui/button';
import { ArrowLeft, Check, ChevronDown, ChevronUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '../../stores/authStore';

type Saved = NonNullable<ReturnType<typeof useFarmerThreshold>['data']>;

/** The form opens with the saved numbers. Before they are here there is nothing to type into, so nothing typed is lost. */
export const FarmerThreshold: React.FC = () => {
  const isKn = useTranslation().i18n.language === 'kn';
  const farmerId = useAuthStore((s) => s.user)?.id || 'u_farmer_1';
  const { data: saved, error, refetch } = useFarmerThreshold(farmerId);
  if (saved) return <ThresholdForm farmerId={farmerId} saved={saved} />;
  if (error) return <ErrorState title={isKn ? 'ಮಾಹಿತಿ ಬರಲಿಲ್ಲ' : 'Your numbers could not be loaded'} message={error.message} onRetry={() => refetch()} />;
  return <CardSkeleton count={2} />;
};

const ThresholdForm: React.FC<{ farmerId: string; saved: Saved }> = ({ farmerId, saved }) => {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const isKn = i18n.language === 'kn';
  const { data: crops = [] } = useCrops();
  const updateThresholdMutation = useUpdateFarmerThreshold();

  const [minKg, setMinKg] = useState(saved.default_min_kg);
  const [showOverrides, setShowOverrides] = useState(false);
  const [perCrop, setPerCrop] = useState<Record<string, number>>(saved.crop_thresholds || {});

  const handleSave = () =>
    updateThresholdMutation.mutate(
      { farmerId, data: { default_min_kg: minKg, per_crop: perCrop } },
      { onSuccess: () => navigate('/farmer') },
    );

  const save = (
    <>
      {updateThresholdMutation.error && <Notice tone="error">{updateThresholdMutation.error.message}</Notice>}
      <Button onClick={handleSave} disabled={updateThresholdMutation.isPending || minKg <= 0} size="xl" className="w-full gap-2 font-black">
        <Check className="h-6 w-6" />
        {t('common.save')}
      </Button>
    </>
  );

  return (
    <div className="flex flex-col gap-5">
      <button type="button" onClick={() => navigate('/farmer')} className="flex min-h-[44px] items-center gap-1.5 self-start text-sm font-bold text-slate-600 hover:text-slate-900 dark:text-slate-300">
        <ArrowLeft className="h-4 w-4" />
        {t('common.back')}
      </button>
      <div>
        <h2>{t('farmer.thresholdTitle')}</h2>
        <p className="mt-1 text-lg text-slate-600 dark:text-slate-300">{t('farmer.thresholdSubtitle')}</p>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start lg:gap-8">
        <div className="flex flex-col gap-5">
          <div className="rounded-3xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <KgInput value={minKg} onChange={setMinKg} />
          </div>
          <Notice tone="info">{t('farmer.thresholdExplanation')}</Notice>
          <div className="hidden space-y-4 lg:block">{save}</div>
        </div>

        {/* Phones open this list when it is wanted; a wide screen has room for it */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <h3 className="hidden px-5 pt-5 text-lg font-semibold lg:block">{t('farmer.cropOverrides')} {isKn ? '(ಬೇಕಿದ್ದರೆ)' : '(Optional)'}</h3>
          <button type="button" aria-expanded={showOverrides} onClick={() => setShowOverrides(!showOverrides)} className="flex w-full items-center justify-between p-4 font-bold lg:hidden">
            {t('farmer.cropOverrides')} {isKn ? '(ಬೇಕಿದ್ದರೆ)' : '(Optional)'}
            {showOverrides ? <ChevronUp className="h-5 w-5" /> : <ChevronDown className="h-5 w-5" />}
          </button>
          <div className={`gap-x-8 px-4 pb-4 sm:grid-cols-2 lg:grid lg:px-5 2xl:grid-cols-3 ${showOverrides ? 'grid' : 'hidden'}`}>
            {crops.map((crop) => (
              <label key={crop.id} className="flex items-center gap-3 border-b border-slate-100 py-2.5 dark:border-slate-800">
                <CropIcon cropId={crop.id} name={crop.name_en} />
                <span className="min-w-0 flex-1 font-semibold leading-tight">{isKn ? crop.name_kn : crop.name_en}</span>
                <input
                  type="number"
                  min={1}
                  value={perCrop[crop.id] ?? ''}
                  placeholder={String(minKg)}
                  aria-label={`${crop.name_en} (kg)`}
                  onChange={(event) => {
                    const { [crop.id]: _removed, ...others } = perCrop;
                    const kg = Number(event.target.value);
                    setPerCrop(kg > 0 ? { ...others, [crop.id]: kg } : others);
                  }}
                  className={`${inputClass} !w-20 text-center font-bold`}
                />
                kg
              </label>
            ))}
          </div>
        </section>
        <div className="space-y-4 lg:hidden">{save}</div>
      </div>
    </div>
  );
};
