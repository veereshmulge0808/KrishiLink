import { unitPrice } from '../../lib/orderText';
import { useCartStore } from '../../stores/cartStore';
import { useMyBuyerProfile } from '../accounts/hooks';
import { useCrops } from '../catalog/hooks';
import { useFees } from '../pricing/hooks';
import { feeFor } from '../../lib/fees';

/** The basket with today's prices, which may have changed since a crop was added. Amounts are in paise. */
export function useCart() {
  const items = useCartStore((state) => state.items);
  const { data: crops = [] } = useCrops();
  const { data: profile, isLoading } = useMyBuyerProfile();
  const { data: fees } = useFees();

  const lines = Object.values(items).map(({ crop: saved, qty_kg }) => {
    const crop = crops.find(({ id }) => id === saved.id) ?? saved;
    return { crop, qty_kg, total: Math.round(unitPrice(crop) * qty_kg) };
  });
  const kg = lines.reduce((sum, line) => sum + line.qty_kg, 0);
  const produce = lines.reduce((sum, line) => sum + line.total, 0);
  const steps = fees?.steps ?? [];
  const delivery = feeFor(steps, kg);
  return {
    lines, kg, produce, delivery, steps,
    total: produce + delivery,
    /** False until the fee has loaded. The total would be too low, so do not show it or let anyone order */
    ready: !!fees,
    address: profile?.address ?? '',
    isLoading,
  };
}
