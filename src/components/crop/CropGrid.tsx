import React from 'react';
import { useCartStore } from '../../stores/cartStore';
import { Crop } from '../../types';
import { CropCard } from './CropCard';

export const CropGrid: React.FC<{ crops: Crop[] }> = ({ crops }) => {
  const { items, addItem, updateQty } = useCartStore();
  return (
    <ul className="rise grid grid-cols-1 border-t border-slate-200 dark:border-slate-800 md:grid-cols-2 md:gap-x-8 xl:grid-cols-3 2xl:grid-cols-4">
      {crops.map((crop, index) => {
        const inCart = items[crop.id]?.qty_kg || 0;
        return (
          <CropCard
            key={crop.id}
            crop={crop}
            index={index}
            quantityInCart={inCart}
            onQuantityChange={(qty) => (qty > 0 && inCart === 0 ? addItem(crop, qty) : updateQty(crop.id, qty))}
          />
        );
      })}
    </ul>
  );
};
