import React, { useRef } from 'react';
import { Link, useViewTransitionState } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { formatPaiseToRupees } from '../../lib/format';
import { unitPrice } from '../../lib/orderText';
import { Crop } from '../../types';
import { flyToBasket } from '../../lib/fly';
import { cropArt, CropIcon } from './CropIcon';
import { QuantityStepper } from './QuantityStepper';

interface CropCardProps {
  crop: Crop;
  quantityInCart: number;
  /** Paise per kg for delivery, to show what a kilogram costs at the door */
  deliveryFee: number;
  onQuantityChange: (qty: number) => void;
  index?: number;
}

/** One line of the price list. */
export const CropCard: React.FC<CropCardProps> = ({ crop, quantityInCart, deliveryFee, onQuantityChange, index = 0 }) => {
  const picture = useRef<HTMLAnchorElement>(null);
  const opening = useViewTransitionState(`/buyer/crop/${crop.id}`);
  const isKn = useTranslation().i18n.language === 'kn';
  const hasPrice = crop.price && crop.price.high > 0;
  const farmerKg = Math.round(crop.farmer_available_kg ?? 0);
  const villages = crop.farmer_villages?.filter(Boolean) ?? [];

  const source =
    farmerKg > 0
      ? isKn
        ? `${farmerKg} kg ರೈತರಿಂದ${villages[0] ? `, ${villages[0]}` : ''}`
        : `${farmerKg} kg from ${villages[0] ? `${villages[0]}${villages.length > 1 ? ` and ${villages.length - 1} more` : ''}` : 'farmers'}`
      : crop.availability === 'OUT'
        ? isKn ? 'ಈಗ ಖಾಲಿಯಾಗಿದೆ' : 'None left today'
        : crop.availability === 'LOW'
          ? isKn ? 'ಸ್ವಲ್ಪವೇ ಉಳಿದಿದೆ' : 'Only a little left'
          : isKn ? 'ಹಬ್‌ನಲ್ಲಿ ಇದೆ' : 'In the hub';

  return (
    <li style={{ '--i': index } as React.CSSProperties} className={`hop-over flex items-center gap-3 border-b border-slate-200 py-3 transition-colors duration-300 dark:border-slate-800 ${quantityInCart > 0 ? 'bg-sign-50 dark:bg-sign-900/20' : ''}`}>
      <Link ref={picture} to={`/buyer/crop/${crop.id}`} viewTransition tabIndex={-1} aria-hidden="true" style={opening ? { viewTransitionName: 'crop' } as React.CSSProperties : undefined} className="shrink-0 pl-1">
        <CropIcon cropId={crop.id} name={crop.name_en} size="lg" />
      </Link>
      <div className="relative min-w-0 flex-1">
        <h3 className="text-lg font-semibold leading-tight">
          <Link to={`/buyer/crop/${crop.id}`} viewTransition className="block after:absolute after:inset-0 hover:underline">{isKn ? crop.name_kn : crop.name_en}</Link>
        </h3>
        {hasPrice ? (
          <p className="leading-snug">
            <span className="text-lg font-bold tabular-nums">{crop.price_is_indicative && (isKn ? 'ಸುಮಾರು ' : 'About ')}{formatPaiseToRupees(unitPrice(crop))}</span>
            <span className="text-slate-600 dark:text-slate-300">/kg</span>
            {deliveryFee > 0 && (
              <span className="block text-sm text-slate-600 dark:text-slate-300">
                {formatPaiseToRupees(unitPrice(crop) + deliveryFee)} {isKn ? 'ಡೆಲಿವರಿ ಸೇರಿ' : 'with delivery'}
              </span>
            )}
          </p>
        ) : (
          <p className="font-medium text-sign-700 dark:text-sign-400">{isKn ? 'ಬೆಲೆ ಇನ್ನೂ ಬಂದಿಲ್ಲ' : 'No price yet'}</p>
        )}
        <p className={`truncate text-sm ${farmerKg > 0 ? 'font-medium text-green-700 dark:text-green-400' : 'text-slate-600 dark:text-slate-300'}`}>
          {source}{crop.is_organic && (isKn ? ', ಸಾವಯವ' : ', organic')}
        </p>
      </div>
      {hasPrice && (
        <div className={`shrink-0 pr-1 ${quantityInCart > 0 ? 'w-[8.5rem]' : 'w-24'}`}>
          <QuantityStepper value={quantityInCart} min={crop.min_order_kg} step={5} unit={crop.unit} onChange={(qty) => {
            if (qty > quantityInCart) flyToBasket(picture.current, cropArt(crop.name_en, crop.id));
            onQuantityChange(qty);
          }} />
        </div>
      )}
    </li>
  );
};
