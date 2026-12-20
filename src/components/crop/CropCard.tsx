import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Crop } from '../../types';
import { CropIcon } from './CropIcon';
import { PriceRangeBadge } from './PriceRangeBadge';
import { QuantityStepper } from './QuantityStepper';
import { useTranslation } from 'react-i18next';
import { Badge } from '../ui/badge';
import { Sprout } from 'lucide-react';

interface CropCardProps {
  crop: Crop;
  quantityInCart: number;
  onQuantityChange: (qty: number) => void;
  className?: string;
}

export const CropCard: React.FC<CropCardProps> = ({
  crop,
  quantityInCart,
  onQuantityChange,
  className = '',
}) => {
  const navigate = useNavigate();
  const { i18n, t } = useTranslation();
  const isKn = i18n.language === 'kn';

  const hasPrice = crop.price && crop.price.high > 0;
  const farmerKg = crop.farmer_available_kg ?? 0;

  const availabilityBadge = {
    SUFFICIENT: { label: isKn ? 'ಲಭ್ಯವಿದೆ' : 'In Stock', variant: 'success' as const },
    LOW: { label: isKn ? 'ಕಡಿಮೆ ಇದೆ' : 'Limited', variant: 'warning' as const },
    OUT: { label: isKn ? 'ಖಾಲಿಯಾಗಿದೆ' : 'Out of Stock', variant: 'destructive' as const },
  }[crop.availability || 'SUFFICIENT'];

  return (
    <div
      onClick={() => navigate(`/buyer/crop/${crop.id}`)}
      className={`group relative flex flex-col justify-between rounded-2xl bg-white p-3 sm:p-4 border shadow-sm hover:shadow-md transition-all cursor-pointer dark:bg-slate-900 ${
        farmerKg > 0
          ? 'border-emerald-300/90 dark:border-emerald-800'
          : 'border-slate-200/90 dark:border-slate-800'
      } ${className}`}
    >
      <div>
        {/* Badges bar */}
        <div className="flex items-center justify-between mb-2.5 gap-1.5 min-h-[22px]">
          <Badge variant={availabilityBadge.variant} className="text-[10px] px-2 py-0.5 whitespace-nowrap">
            {availabilityBadge.label}
          </Badge>

          {crop.is_organic && (
            <span
              className="inline-flex items-center gap-0.5 text-[10px] font-extrabold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-800 shrink-0 whitespace-nowrap"
              title="Certified Organic"
            >
              <span>🌱</span>
              <span className="hidden xs:inline">{t('buyer.organic')}</span>
            </span>
          )}
        </div>

        {/* Icon & Name */}
        <div className="flex flex-col items-center py-1 text-center">
          <div className="p-2 rounded-2xl bg-slate-50 dark:bg-slate-800/80 mb-2 group-hover:scale-105 transition-transform flex items-center justify-center">
            <CropIcon emoji={crop.image_emoji} cropId={crop.id} name={crop.name_en} size="lg" />
          </div>

          <h4 className="font-extrabold text-slate-900 text-sm sm:text-base leading-snug line-clamp-2 min-h-[38px] flex items-center justify-center dark:text-white">
            {isKn ? crop.name_kn : crop.name_en}
          </h4>

          <p className="text-xs text-slate-400 font-medium truncate max-w-full">
            {isKn ? crop.name_en : crop.name_kn}
          </p>
        </div>

        {/* Live Farmer Supply Chip */}
        {farmerKg > 0 && (
          <div className="mt-2 flex items-center justify-center">
            <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800">
              <Sprout className="h-3 w-3 shrink-0" />
              <span>
                {Math.round(farmerKg)} kg {isKn ? 'ರೈತರಿಂದ' : 'from farmers'}
              </span>
            </span>
          </div>
        )}

        {/* Price & Min order */}
        <div className="mt-2.5 text-center">
          {hasPrice ? (
            <>
              <PriceRangeBadge low={crop.price.low} high={crop.price.high} unit={crop.unit} />
              {crop.price_is_indicative && (
                <p className="text-[10px] font-semibold text-amber-600 mt-0.5">
                  {isKn ? 'ಅಂದಾಜು ಬೆಲೆ' : 'Indicative price'}
                </p>
              )}
            </>
          ) : (
            <p className="text-xs font-bold text-amber-600 py-1">
              {isKn ? 'ಬೆಲೆ ನಿಗದಿ ಬಾಕಿ' : 'Price pending'}
            </p>
          )}
          <p className="text-[11px] text-slate-500 font-semibold mt-1">
            {t('buyer.minOrder', { min: crop.min_order_kg })}
          </p>
        </div>
      </div>

      {/* Stepper / Add button */}
      <div className="mt-3.5 pt-2.5 border-t border-slate-100 dark:border-slate-800" onClick={(e) => e.stopPropagation()}>
        {hasPrice ? (
          <QuantityStepper
            value={quantityInCart}
            min={crop.min_order_kg}
            step={5}
            unit={crop.unit}
            onChange={onQuantityChange}
          />
        ) : (
          <button
            type="button"
            onClick={() => navigate(`/buyer/crop/${crop.id}`)}
            className="w-full py-2 px-3 rounded-xl border border-slate-200 bg-slate-50 text-slate-600 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300 font-bold text-xs min-h-[44px]"
          >
            {isKn ? 'ವಿವರ ನೋಡಿ' : 'View Harvest'}
          </button>
        )}
      </div>
    </div>
  );
};
