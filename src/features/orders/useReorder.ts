import { useNavigate } from 'react-router-dom';
import { useCartStore } from '../../stores/cartStore';
import { Order } from '../../types';
import { useCrops } from '../catalog/hooks';

/** Puts an old order back in the basket, at today's price and not the old one. */
export function useReorder() {
  const navigate = useNavigate();
  const { data: crops = [] } = useCrops();
  const addItem = useCartStore((state) => state.addItem);
  const reorder = (order: Order) => {
    for (const item of order.items) {
      const crop = crops.find(({ id }) => id === item.crop_id);
      if (crop && crop.price.high > 0) addItem(crop, Math.max(item.qty_kg, crop.min_order_kg));
    }
    navigate('/buyer/cart');
  };
  return { reorder, ready: crops.length > 0 };
}
