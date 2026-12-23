import { unitPrice } from '../../lib/orderText';
import { useCartStore } from '../../stores/cartStore';
import { useMyBuyerProfile } from '../accounts/hooks';
import { useCrops } from '../catalog/hooks';

/** The basket with today's prices, which may have changed since a crop was added. Amounts are in paise. */
export function useCart() {
  const items = useCartStore((state) => state.items);
  const { data: crops = [] } = useCrops();
  const { data: profile, isLoading } = useMyBuyerProfile();

  const lines = Object.values(items).map(({ crop: saved, qty_kg }) => {
    const crop = crops.find(({ id }) => id === saved.id) ?? saved;
    return { crop, qty_kg, total: Math.round(unitPrice(crop) * qty_kg) };
  });
  const kg = lines.reduce((sum, line) => sum + line.qty_kg, 0);
  const produce = lines.reduce((sum, line) => sum + line.total, 0);
  const delivery = Math.round(kg * (profile?.delivery_fee_per_kg ?? 0));
  return { lines, kg, produce, delivery, total: produce + delivery, address: profile?.address ?? '', isLoading };
}
