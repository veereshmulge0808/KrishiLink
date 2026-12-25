import React, { useState } from 'react';
import { useSay } from '../../i18n/say';
import { CallButton } from '../../components/call/CallButton';
import { DataTable, type Column } from '../../components/common/DataTable';
import { ErrorState } from '../../components/common/ErrorState';
import { Notice } from '../../components/common/Notice';
import { StatusBadge } from '../../components/common/StatusBadge';
import { TextField } from '../../components/forms/Field';
import { FormDialog } from '../../components/forms/FormDialog';
import { Button } from '../../components/ui/button';
import {
  useAdminSettlements, useApproveSettlement, useCalculateSettlements, useMarkRefundSent, useMarkSettlementPaid, useReceivables, useRefunds,
} from '../../features/payments/hooks';
import { formatDate, formatPaiseToRupees, getIstDateString } from '../../lib/format';
import type { Refund } from '../../lib/api';
import { FarmerSettlement } from '../../types';

const STATUS = {
  DUE: { label: 'Check', tone: 'warning' },
  APPROVED: { label: 'Ready to pay', tone: 'info' },
  PAID: { label: 'Paid', tone: 'success' },
} as const;

const PayForm: React.FC<{ settlement: FarmerSettlement; onClose: () => void; onSaved: (message: string) => void }> = ({ settlement, onClose, onSaved }) => {
  const say = useSay();
  const markPaid = useMarkSettlementPaid();
  const [reference, setReference] = useState('');
  return (
    <FormDialog
      title={say('Pay {name}', { name: settlement.farmer_name })}
      description={say('Send {amount} from your bank or UPI app, then write the reference number here.', { amount: formatPaiseToRupees(settlement.net_amount) })}
      submitLabel={say('Mark as paid')}
      save={markPaid}
      onSubmit={() => markPaid.mutate({ id: settlement.id, reference: reference.trim() }, {
        onSuccess: () => { onSaved(say('Payment to {name} recorded.', { name: settlement.farmer_name })); onClose(); },
      })}
      onClose={onClose}
    >
      <p className="rounded-xl bg-slate-50 dark:bg-slate-800 p-3 text-sm">
        {say('UPI ID:')} <span className="font-bold select-all">{settlement.upi_id || say('missing. Add it on the Farmers page.')}</span>
      </p>
      <TextField label={say('Reference number (UTR)')} required minLength={6} maxLength={80} pattern="[A-Za-z0-9/_\-]+" value={reference} onChange={setReference} />
    </FormDialog>
  );
};

const RefundForm: React.FC<{ refund: Refund; onClose: () => void; onSaved: (message: string) => void }> = ({ refund, onClose, onSaved }) => {
  const say = useSay();
  const markSent = useMarkRefundSent();
  const [reference, setReference] = useState('');
  return (
    <FormDialog
      title={say('Refund {name}', { name: refund.buyer_name })}
      description={say('Send {amount} from your bank or UPI app, then write the reference number here.', { amount: formatPaiseToRupees(refund.amount) })}
      submitLabel={say('Mark as sent')}
      save={markSent}
      onSubmit={() => markSent.mutate({ id: refund.id, reference: reference.trim() }, {
        onSuccess: () => { onSaved(say('Refund to {name} recorded.', { name: refund.buyer_name })); onClose(); },
      })}
      onClose={onClose}
    >
      <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 dark:bg-slate-800 p-3 text-sm">
        <p>{say('The buyer paid with reference')} <span className="font-bold select-all break-all">{refund.paid_with ?? say('not recorded')}</span></p>
        <CallButton size="sm" variant="outline" name={refund.buyer_name} phone={refund.buyer_phone ?? undefined} label={say('Call buyer')} />
      </div>
      <TextField label={say('Refund reference (UTR)')} required minLength={6} maxLength={80} pattern="[A-Za-z0-9/_\-]+" value={reference} onChange={setReference} />
    </FormDialog>
  );
};

/** Money to give back to buyers. Hidden until there is a first refund. */
const Refunds: React.FC = () => {
  const say = useSay();
  const { data: refunds = [], error } = useRefunds();
  const [sending, setSending] = useState<Refund | null>(null);
  const [message, setMessage] = useState('');
  const waiting = refunds.filter((refund) => !refund.sent);
  const columns: Column<Refund>[] = [
    { header: say('Buyer'), accessorKey: 'buyer_name', sortable: true, cell: (row) => <><p className="font-bold">{row.buyer_name}</p><p className="text-xs text-slate-500">{say('Order')} #{row.order_id.slice(0, 8)}</p></> },
    { header: say('Why'), cell: (row) => (row.order_status === 'CANCELLED' ? say('Order cancelled') : say('Produce not accepted')) },
    { header: say('Since'), accessorKey: 'created_at', sortable: true, cell: (row) => formatDate(row.created_at) },
    { header: say('Refund'), accessorKey: 'amount', sortable: true, cell: (row) => <span className="font-black">{formatPaiseToRupees(row.amount)}</span> },
    { header: say('Status'), accessorKey: 'sent', cell: (row) => <StatusBadge status={row.sent ? say('Sent') : say('To send')} variant={row.sent ? 'success' : 'warning'} /> },
    {
      header: '',
      cell: (row) => (
        <div className="text-right">
          {row.sent ? <span className="text-xs text-slate-500">{row.reference}</span> : <Button size="sm" onClick={() => setSending(row)}>{say('Refund')}</Button>}
        </div>
      ),
    },
  ];
  if (error) return <Notice tone="error">{say('Could not load refunds.')} {error.message}</Notice>;
  if (refunds.length === 0) return null;
  return (
    <section className="space-y-4">
      <div>
        <h3 className="font-black">{say('Refunds to buyers')}</h3>
        <p className="text-sm text-slate-500">
          {waiting.length
            ? say(waiting.length === 1 ? '{amount} to give back in {n} refund' : '{amount} to give back in {n} refunds', { amount: formatPaiseToRupees(waiting.reduce((total, row) => total + row.amount, 0)), n: waiting.length })
            : say('Every refund has been sent')}
        </p>
      </div>
      {message && <Notice tone="success" onClose={() => setMessage('')}>{message}</Notice>}
      <DataTable data={refunds} columns={columns} searchKey="buyer_name" searchPlaceholder={say('Search buyer')} filename="refunds.csv" />
      {sending && <RefundForm refund={sending} onClose={() => setSending(null)} onSaved={setMessage} />}
    </section>
  );
};

export const Payments: React.FC = () => {
  const say = useSay();
  const { data: settlements = [], isLoading, error, refetch } = useAdminSettlements();
  const receivables = useReceivables();
  const calculate = useCalculateSettlements();
  const approve = useApproveSettlement();
  const [day, setDay] = useState(getIstDateString(0));
  const [paying, setPaying] = useState<FarmerSettlement | null>(null);
  const [message, setMessage] = useState('');

  const unpaid = settlements.filter((row) => row.status !== 'PAID');
  const sum = (rows: FarmerSettlement[]) => formatPaiseToRupees(rows.reduce((total, row) => total + row.net_amount, 0));
  const buckets = receivables.data?.buckets;
  const problem = calculate.error ?? approve.error;

  const columns: Column<FarmerSettlement>[] = [
    { header: say('Farmer'), accessorKey: 'farmer_name', sortable: true, cell: (row) => <><p className="font-bold">{row.farmer_name}</p><p className="text-xs text-slate-500">{row.upi_id || say('No UPI ID')}</p></> },
    { header: say('Collected on'), accessorKey: 'date', sortable: true, cell: (row) => formatDate(row.date) },
    { header: say('Accepted'), accessorKey: 'accepted_kg', sortable: true, cell: (row) => `${row.accepted_kg} kg` },
    { header: say('Produce value'), accessorKey: 'gross_amount', cell: (row) => formatPaiseToRupees(row.gross_amount) },
    // Only while there are statements with deductions
    ...(settlements.some((row) => row.net_amount !== row.gross_amount) ? [
      { header: say('Commission'), accessorKey: 'commission_amount', cell: (row) => `− ${formatPaiseToRupees(row.commission_amount)}` },
      { header: say('Transport'), accessorKey: 'logistics_share', cell: (row) => `− ${formatPaiseToRupees(row.logistics_share)}` },
    ] satisfies Column<FarmerSettlement>[] : []),
    { header: say('To pay'), accessorKey: 'net_amount', sortable: true, cell: (row) => <span className="font-black">{formatPaiseToRupees(row.net_amount)}</span> },
    { header: say('Status'), accessorKey: 'status', sortable: true, cell: (row) => <StatusBadge status={say(STATUS[row.status].label)} variant={STATUS[row.status].tone} /> },
    {
      header: '',
      cell: (row) => (
        <div className="text-right">
          {row.status === 'DUE' && <Button size="sm" disabled={approve.isPending} onClick={() => approve.mutate(row.id)}>{say('Approve')}</Button>}
          {row.status === 'APPROVED' && <Button size="sm" onClick={() => setPaying(row)}>{say('Pay')}</Button>}
          {row.status === 'PAID' && <span className="text-xs text-slate-500">{row.utr}</span>}
        </div>
      ),
    },
  ];

  if (error && settlements.length === 0) return <ErrorState title={say('Could not load payments')} message={error.message} onRetry={() => refetch()} />;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-black">{say('Payments')}</h2>
        <p className="text-sm text-slate-500 mt-1">{say('Work out what farmers are owed, pay them, and see which buyers still owe money.')}</p>
      </div>

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="font-black">{say('Farmers')}</h3>
            <p className="text-sm text-slate-500">{say(unpaid.length === 1 ? '{amount} still to pay to {n} farmer' : '{amount} still to pay to {n} farmers', { amount: sum(unpaid), n: unpaid.length })}</p>
          </div>
          <form
            className="flex items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              setMessage('');
              calculate.mutate(day, {
                onSuccess: ({ total }) => setMessage(total
                  ? say(total === 1 ? '{n} payment worked out for {day}.' : '{n} payments worked out for {day}.', { n: total, day: formatDate(day) })
                  : say('Nothing to pay for {day} yet. Each load must be weighed at the hub, and the day needs a published price.', { day: formatDate(day) })),
              });
            }}
          >
            <TextField label={say('Collection day')} type="date" required value={day} onChange={setDay} />
            <Button type="submit" className="h-11" disabled={calculate.isPending}>{say('Work out payments')}</Button>
          </form>
        </div>
        {message && <Notice tone="info" onClose={() => setMessage('')}>{message}</Notice>}
        {problem && <Notice tone="error">{problem.message}</Notice>}
        <DataTable data={settlements} columns={columns} isLoading={isLoading} searchKey="farmer_name" searchPlaceholder={say('Search farmer')} filename="farmer-payments.csv" />
      </section>

      <Refunds />

      <section className="space-y-3">
        <div>
          <h3 className="font-black">{say('Buyers')}</h3>
          <p className="text-sm text-slate-500">
            {receivables.data ? say('{amount} not yet paid, by age of the order', { amount: formatPaiseToRupees(receivables.data.total) }) : receivables.error?.message ?? say('Loading…')}
          </p>
        </div>
        {buckets && (
          <dl className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {([['0_7', say('Up to 7 days')], ['8_15', say('8 to 15 days')], ['16_30', say('16 to 30 days')], ['over_30', say('More than 30 days')]] as const).map(([key, label]) => (
              <div key={key} className={`p-4 rounded-2xl border ${key === 'over_30' && buckets[key] > 0 ? 'bg-red-50 border-red-200 text-red-900 dark:bg-red-950/40 dark:border-red-800 dark:text-red-200' : 'bg-white border-slate-200 dark:bg-slate-900 dark:border-slate-800'}`}>
                <dt className="text-sm">{label}</dt>
                <dd className="text-xl font-black mt-1">{formatPaiseToRupees(buckets[key])}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      {paying && <PayForm settlement={paying} onClose={() => setPaying(null)} onSaved={setMessage} />}
    </div>
  );
};
