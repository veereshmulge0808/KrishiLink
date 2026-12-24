import React, { useState } from 'react';
import { CallButton } from '../../components/call/CallButton';
import { DataTable, type Column } from '../../components/common/DataTable';
import { ErrorState } from '../../components/common/ErrorState';
import { Notice } from '../../components/common/Notice';
import { StatusBadge } from '../../components/common/StatusBadge';
import { inputClass, TextField } from '../../components/forms/Field';
import { FormDialog } from '../../components/forms/FormDialog';
import { Button } from '../../components/ui/button';
import { useAdminOrders, useAllocateOrder, useCancelOrderAsAdmin } from '../../features/orders/hooks';
import { formatDate, formatPaiseToRupees } from '../../lib/format';
import { lineTotals, orderStatusText, slotLabel } from '../../lib/orderText';
import { Order } from '../../types';

const shortId = (id: string) => id.slice(0, 8);
const orderedKg = (order: Order) => order.items.reduce((sum, item) => sum + item.qty_kg, 0);
const canChange = (order: Order) => order.status === 'PLACED' || order.status === 'CONFIRMED';

const OrderForm: React.FC<{ order: Order; onClose: () => void; onSaved: (message: string) => void }> = ({ order, onClose, onSaved }) => {
  const allocate = useAllocateOrder();
  const cancel = useCancelOrderAsAdmin();
  const editable = canChange(order);
  const [weights, setWeights] = useState<Record<string, string>>(() =>
    Object.fromEntries(order.items.map((item) => [item.crop_id, String(order.status === 'PLACED' ? item.qty_kg : item.confirmed_kg ?? item.qty_kg)])));
  const [reference, setReference] = useState(order.payment_reference ?? '');
  const [askCancel, setAskCancel] = useState(false);
  const paid = !!order.payment_reference || order.payment_status === 'SUCCESS';
  const total = order.items.reduce((sum, item) => sum + Math.round(Number(weights[item.crop_id]) * lineTotals(item, order.status).price), 0);

  const submit = () => {
    if (!editable) return onClose();
    allocate.mutate(
      {
        id: order.id,
        items: order.items.map((item) => ({ crop_id: item.crop_id, confirmed_kg: Number(weights[item.crop_id]) })),
        payment_reference: paid ? undefined : reference.trim(),
      },
      { onSuccess: () => { onSaved(`Order ${shortId(order.id)} confirmed. It can now be planned under Plan routes.`); onClose(); } },
    );
  };

  return (
    <FormDialog
      title={`${order.buyer_name ?? 'Order'} · ${shortId(order.id)}`}
      description={`${formatDate(order.delivery_date)}, ${slotLabel(order.slot)} · ${order.address}`}
      submitLabel={!editable ? 'Done' : order.status === 'PLACED' ? 'Confirm order' : 'Save weights'}
      save={{ isPending: allocate.isPending || cancel.isPending, error: allocate.error ?? cancel.error }}
      onSubmit={submit}
      onClose={onClose}
      extraAction={editable && (askCancel ? (
        <Button type="button" variant="destructive" disabled={cancel.isPending} onClick={() => cancel.mutate(order.id, { onSuccess: () => { onSaved(`Order ${shortId(order.id)} cancelled.`); onClose(); } })}>
          Yes, cancel this order
        </Button>
      ) : (
        <Button type="button" variant="ghost" className="text-red-600" onClick={() => setAskCancel(true)}>Cancel order</Button>
      ))}
    >
      <div className="flex items-center justify-between gap-3">
        <StatusBadge status={orderStatusText(order.status).label} variant={orderStatusText(order.status).tone} />
        <CallButton size="sm" variant="outline" name={order.buyer_name} phone={order.buyer_phone} label="Call buyer" />
      </div>
      <ul className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
        {order.items.map((item) => {
          const line = lineTotals(item, order.status);
          return (
            <li key={item.crop_id} className="p-3 flex items-center justify-between gap-3 text-sm">
              <div>
                <p className="font-bold">{item.crop?.name_en ?? item.crop_name}</p>
                <p className="text-slate-500">Ordered {item.qty_kg} kg at {formatPaiseToRupees(line.price)}/kg</p>
              </div>
              {editable ? (
                <label className="flex items-center gap-2 shrink-0">
                  <input
                    type="number" min={0} max={item.qty_kg} step="0.1" required aria-label={`Confirmed kg of ${item.crop?.name_en ?? item.crop_name}`}
                    value={weights[item.crop_id]}
                    onChange={(event) => setWeights((all) => ({ ...all, [item.crop_id]: event.target.value }))}
                    className={`${inputClass} !w-24 text-right`}
                  />
                  kg
                </label>
              ) : <span className="font-bold">{line.kg} kg</span>}
            </li>
          );
        })}
      </ul>
      <p className="flex justify-between text-sm">
        <span className="text-slate-500">{editable ? 'Produce at these weights' : 'Total with delivery'}</span>
        <span className="font-black">{formatPaiseToRupees(editable ? total : order.total)}</span>
      </p>
      {paid
        ? (
          <p className="text-sm text-slate-500">
            Paid{order.payment_reference ? `, reference ${order.payment_reference}` : ''}.
            {!!order.refund && ` ${formatPaiseToRupees(order.refund)} ${order.refund_sent ? 'was returned to the buyer' : 'must be returned to the buyer'}.`}
          </p>
        )
        : editable && (
          <TextField
            label="Payment reference" required minLength={6} maxLength={80} value={reference} onChange={setReference}
            hint={`Check that ${formatPaiseToRupees(order.total)} has arrived, then write the UPI or bank reference.`}
          />
        )}
    </FormDialog>
  );
};

export const Orders: React.FC = () => {
  const { data: orders = [], isLoading, error, refetch } = useAdminOrders();
  const [open, setOpen] = useState<Order | null>(null);
  const [onlyWaiting, setOnlyWaiting] = useState(false);
  const [message, setMessage] = useState('');
  const waiting = orders.filter((order) => order.status === 'PLACED');

  const columns: Column<Order>[] = [
    {
      header: 'Buyer', accessorKey: 'buyer_name', sortable: true,
      cell: (order) => <><p className="font-bold">{order.buyer_name}</p><p className="text-xs text-slate-500">#{shortId(order.id)}</p></>,
    },
    {
      header: 'Delivery', accessorKey: 'delivery_date', sortable: true,
      cell: (order) => <><p>{formatDate(order.delivery_date)}</p><p className="text-xs text-slate-500">{slotLabel(order.slot)}</p></>,
    },
    {
      header: 'Produce',
      cell: (order) => (
        <div className="max-w-xs">
          <p className="font-semibold">{orderedKg(order)} kg</p>
          <p className="text-xs text-slate-500 line-clamp-1">{order.items.map((item) => item.crop?.name_en ?? item.crop_name).join(', ')}</p>
        </div>
      ),
    },
    { header: 'Total', accessorKey: 'total', sortable: true, cell: (order) => <span className="font-bold">{formatPaiseToRupees(order.total)}</span> },
    {
      header: 'Payment', accessorKey: 'payment_status',
      cell: (order) => (order.refund
        ? <span className="font-semibold">{formatPaiseToRupees(order.refund)} {order.refund_sent ? 'returned' : 'to return'}</span>
        : order.payment_status === 'SUCCESS' ? 'Paid' : order.status === 'CANCELLED' || !order.total ? 'None' : <span className="font-semibold text-amber-700 dark:text-amber-400">Not confirmed</span>),
    },
    { header: 'Status', accessorKey: 'status', sortable: true, cell: (order) => <StatusBadge status={orderStatusText(order.status).label} variant={orderStatusText(order.status).tone} /> },
    {
      header: '',
      cell: (order) => <div className="text-right"><Button size="sm" variant={order.status === 'PLACED' ? 'default' : 'outline'} onClick={() => setOpen(order)}>{order.status === 'PLACED' ? 'Confirm' : 'Open'}</Button></div>,
    },
  ];

  if (error && orders.length === 0) return <ErrorState title="Could not load orders" message={error.message} onRetry={() => refetch()} />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-black">Orders</h2>
          <p className="text-sm text-slate-500 mt-1">Confirm the payment and the weights. The order then moves to Plan routes.</p>
        </div>
        <label className="flex items-center gap-2 text-sm font-semibold min-h-[40px]">
          <input type="checkbox" checked={onlyWaiting} onChange={(event) => setOnlyWaiting(event.target.checked)} className="h-4 w-4 accent-primary" />
          Only orders waiting for confirmation ({waiting.length})
        </label>
      </div>
      {message && <Notice tone="success" onClose={() => setMessage('')}>{message}</Notice>}
      <DataTable
        data={onlyWaiting ? waiting : orders}
        columns={columns}
        isLoading={isLoading}
        searchText={(order) => [order.id, order.buyer_name, order.address].join(' ')}
        searchPlaceholder="Search buyer or order number"
        filename="orders.csv"
      />
      {open && <OrderForm order={open} onClose={() => setOpen(null)} onSaved={setMessage} />}
    </div>
  );
};
