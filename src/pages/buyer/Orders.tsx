import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, Package, RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '../../components/common/EmptyState';
import { ErrorState } from '../../components/common/ErrorState';
import { TableSkeleton } from '../../components/common/Skeletons';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Button } from '../../components/ui/button';
import { useCrops } from '../../features/catalog/hooks';
import { useOrders } from '../../features/orders/hooks';
import { formatDate, formatPaiseToRupees } from '../../lib/format';
import { lineTotals, orderStatusText, slotLabel } from '../../lib/orderText';
import { useCartStore } from '../../stores/cartStore';
import { Order } from '../../types';

export const Orders: React.FC = () => {
  const navigate = useNavigate();
  const { data: orders = [], isLoading, error, refetch } = useOrders();
  const { data: crops = [] } = useCrops();
  const { addItem } = useCartStore();
  const { t, i18n } = useTranslation();
  const isKn = i18n.language === 'kn';

  // Today's crop record, so the basket shows today's price and not the old one
  const reorder = (order: Order) => {
    for (const item of order.items) {
      const crop = crops.find(({ id }) => id === item.crop_id);
      if (crop && crop.price.high > 0) addItem(crop, Math.max(item.qty_kg, crop.min_order_kg));
    }
    navigate('/buyer/cart');
  };

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto flex flex-col gap-4">
      <h2 className="text-xl sm:text-2xl font-black">{t('buyer.ordersTitle')}</h2>

      {isLoading ? (
        <TableSkeleton rows={4} />
      ) : error ? (
        <ErrorState title="Could not load your orders" message={error.message} onRetry={() => refetch()} />
      ) : orders.length === 0 ? (
        <EmptyState
          icon={<Package className="h-8 w-8" />}
          title="No orders yet"
          description="Your orders and their delivery status are shown here."
          actionLabel="Browse produce"
          onAction={() => navigate('/buyer')}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {orders.map((order) => {
            const status = orderStatusText(order.status, isKn);
            const kg = order.items.reduce((sum, item) => sum + lineTotals(item, order.status).kg, 0);
            return (
              <article key={order.id} className="p-5 rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-bold">{formatDate(order.delivery_date)}</h3>
                    <p className="text-sm text-slate-500">{slotLabel(order.slot)} · #{order.id.slice(0, 8)}</p>
                  </div>
                  <StatusBadge status={status.label} variant={status.tone} />
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-300 line-clamp-2">
                  {order.items.map((item) => (isKn ? item.crop?.name_kn : item.crop?.name_en) ?? item.crop_name).filter(Boolean).join(', ')}
                </p>
                <p className="flex justify-between font-bold">
                  <span>{Math.round(kg * 100) / 100} kg</span>
                  <span>
                    {formatPaiseToRupees(order.total)}
                    {order.payment_status !== 'SUCCESS' && order.status !== 'CANCELLED' && (
                      <span className="font-semibold text-sm text-amber-700 dark:text-amber-400"> · to pay</span>
                    )}
                  </span>
                </p>
                <div className="flex gap-2 mt-auto">
                  <Button variant="outline" disabled={crops.length === 0} onClick={() => reorder(order)} className="flex-1 h-11">
                    <RotateCcw className="h-4 w-4 mr-1.5" />
                    {t('buyer.reorder')}
                  </Button>
                  <Button onClick={() => navigate(`/buyer/orders/${order.id}`)} className="flex-1 h-11">
                    {order.status === 'OUT_FOR_DELIVERY' ? 'Track' : 'View order'}
                    <ChevronRight className="h-4 w-4 ml-1" />
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
