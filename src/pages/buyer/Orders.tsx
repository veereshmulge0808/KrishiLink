import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, Package, RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSay } from '../../i18n/say';
import { EmptyState } from '../../components/common/EmptyState';
import { ErrorState } from '../../components/common/ErrorState';
import { TableSkeleton } from '../../components/common/Skeletons';
import { StatusBadge } from '../../components/common/StatusBadge';
import { CropIcon } from '../../components/crop/CropIcon';
import { Button } from '../../components/ui/button';
import { useOrders } from '../../features/orders/hooks';
import { useReorder } from '../../features/orders/useReorder';
import { formatDate, formatPaiseToRupees } from '../../lib/format';
import { lineTotals, orderStatusText, slotLabel } from '../../lib/orderText';

export const Orders: React.FC = () => {
  const navigate = useNavigate();
  const { data: orders = [], isLoading, error, refetch } = useOrders();
  const { reorder, ready } = useReorder();
  const { t, i18n } = useTranslation();
  const isKn = i18n.language === 'kn';
  const say = useSay();

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl sm:text-2xl font-black">{t('buyer.ordersTitle')}</h2>

      {isLoading ? (
        <TableSkeleton rows={4} />
      ) : error ? (
        <ErrorState title={say('Could not load your orders')} message={error.message} onRetry={() => refetch()} />
      ) : orders.length === 0 ? (
        <EmptyState
          icon={<Package className="h-8 w-8" />}
          title={isKn ? 'ಇನ್ನೂ ಆರ್ಡರ್ ಇಲ್ಲ' : 'No orders yet'}
          description={isKn ? 'ನಿಮ್ಮ ಆರ್ಡರ್‌ಗಳು ಇಲ್ಲಿ ಕಾಣುತ್ತವೆ.' : 'Your orders and their delivery status are shown here.'}
          actionLabel={isKn ? 'ಮಾರುಕಟ್ಟೆಗೆ ಹೋಗಿ' : 'Go to the market'}
          onAction={() => navigate('/buyer')}
        />
      ) : (
        <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(min(100%,23rem),1fr))]">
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
                <div className="flex -space-x-1">
                  {order.items.slice(0, 6).map((item) => <CropIcon key={item.crop_id} cropId={item.crop_id} name={item.crop?.name_en ?? item.crop_name} />)}
                </div>
                <p className="text-slate-600 dark:text-slate-300 line-clamp-2">
                  {order.items.map((item) => (isKn ? item.crop?.name_kn : item.crop?.name_en) ?? item.crop_name).filter(Boolean).join(', ')}
                </p>
                <p className="flex justify-between font-bold">
                  <span>{Math.round(kg * 100) / 100} kg</span>
                  <span>
                    {formatPaiseToRupees(order.total)}
                    {order.payment_status !== 'SUCCESS' && order.status !== 'CANCELLED' && order.total > 0 && (
                      <span className="font-semibold text-sm text-amber-700 dark:text-amber-400"> {isKn ? 'ಪಾವತಿ ಬಾಕಿ' : 'to pay'}</span>
                    )}
                  </span>
                </p>
                <div className="flex gap-2 mt-auto">
                  <Button variant="outline" disabled={!ready} onClick={() => reorder(order)} className="flex-1 h-11">
                    <RotateCcw className="h-4 w-4 mr-1.5" />
                    {t('buyer.reorder')}
                  </Button>
                  <Button onClick={() => navigate(`/buyer/orders/${order.id}`)} className="flex-1 h-11">
                    {order.status === 'OUT_FOR_DELIVERY' ? (isKn ? 'ಎಲ್ಲಿದೆ ನೋಡಿ' : 'Track') : isKn ? 'ಆರ್ಡರ್ ನೋಡಿ' : 'View order'}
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
