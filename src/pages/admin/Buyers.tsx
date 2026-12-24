import React, { useState } from 'react';
import { useSay } from '../../i18n/say';
import { DataTable, type Column } from '../../components/common/DataTable';
import { ErrorState } from '../../components/common/ErrorState';
import { Notice } from '../../components/common/Notice';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Field, inputClass, TextField } from '../../components/forms/Field';
import { FormDialog } from '../../components/forms/FormDialog';
import { MapPointField, parsePoint, pointText } from '../../components/forms/MapPointField';
import { Button } from '../../components/ui/button';
import { useBuyers, useUpdateBuyer } from '../../features/accounts/hooks';
import { useHubs } from '../../features/hubs/hooks';
import type { BuyerRecord } from '../../lib/api/admin';
import { buyerType } from '../../lib/buyerType';
import { formatPaiseToRupees } from '../../lib/format';

const BuyerForm: React.FC<{ buyer: BuyerRecord; onClose: () => void; onSaved: (message: string) => void }> = ({ buyer, onClose, onSaved }) => {
  const say = useSay();
  const { data: hubs = [] } = useHubs();
  const update = useUpdateBuyer();
  const [name, setName] = useState(buyer.business_name);
  const [address, setAddress] = useState(buyer.address ?? '');
  const [point, setPoint] = useState(pointText(buyer.location));
  const [hub, setHub] = useState(buyer.delivery_hub_id ?? '');

  const submit = () => {
    const position = parsePoint(point);
    update.mutate(
      { id: buyer.user_id, business_name: name.trim(), address: address.trim(), delivery_hub_id: hub || undefined, lat: position?.lat, lng: position?.lng },
      { onSuccess: () => { onSaved(say('{name} saved.', { name: name.trim() })); onClose(); } },
    );
  };

  return (
    <FormDialog title={buyer.business_name} description={`${buyer.name} · ${buyer.phone}`} submitLabel={say('Save buyer')} save={update} disabled={!!point && !parsePoint(point)} onSubmit={submit} onClose={onClose}>
      <TextField label={say('Business name')} required maxLength={160} value={name} onChange={setName} />
      <TextField label={say('Delivery address')} maxLength={500} value={address} onChange={setAddress} />
      <MapPointField value={point} onChange={setPoint} />
      <Field label={say('Delivered from')}>
        <select className={inputClass} value={hub} onChange={(event) => setHub(event.target.value)}>
          <option value="">{say('Not chosen')}</option>
          {hubs.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </Field>
    </FormDialog>
  );
};

export const Buyers: React.FC = () => {
  const say = useSay();
  const { data: buyers = [], isLoading, error, refetch } = useBuyers();
  const approve = useUpdateBuyer();
  const [editing, setEditing] = useState<BuyerRecord | null>(null);
  const [message, setMessage] = useState('');

  const columns: Column<BuyerRecord>[] = [
    {
      header: say('Business'), accessorKey: 'business_name', sortable: true,
      cell: (buyer) => (
        <>
          <p className="font-bold">{buyer.business_name}</p>
          <p className="text-xs text-slate-500">{[buyerType(buyer.business_type), buyer.gstin && `GSTIN ${buyer.gstin}`].filter(Boolean).join(' · ')}</p>
        </>
      ),
    },
    { header: say('Contact'), accessorKey: 'phone', cell: (buyer) => <><p>{buyer.name}</p><p className="text-xs text-slate-500">{buyer.phone}</p></> },
    {
      header: say('Delivery address'), accessorKey: 'address',
      cell: (buyer) => (
        <div className="max-w-xs">
          <p className="line-clamp-2">{buyer.address || say('Not given')}</p>
          {!buyer.location && <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">{say('No map position')}</p>}
        </div>
      ),
    },
    { header: say('Delivered from'), accessorKey: 'delivery_hub_name', sortable: true },
    { header: say('Unpaid'), accessorKey: 'credit_due', sortable: true, cell: (buyer) => formatPaiseToRupees(buyer.credit_due) },
    {
      header: say('Account'), accessorKey: 'approved', sortable: true,
      cell: (buyer) => <StatusBadge status={buyer.approved ? say('Approved') : say('Waiting for approval')} variant={buyer.approved ? 'success' : 'warning'} />,
    },
    {
      header: '',
      cell: (buyer) => (
        <div className="flex justify-end gap-2">
          {!buyer.approved && (
            <Button size="sm" disabled={approve.isPending} onClick={() => approve.mutate({ id: buyer.user_id, approved: true }, { onSuccess: () => setMessage(say('{name} approved.', { name: buyer.business_name })) })}>{say('Approve')}</Button>
          )}
          <Button size="sm" variant="outline" onClick={() => setEditing(buyer)}>{say('Edit')}</Button>
        </div>
      ),
    },
  ];

  if (error && buyers.length === 0) return <ErrorState title={say('Could not load buyers')} message={error.message} onRetry={() => refetch()} />;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-black">{say('Buyers')}</h2>
        <p className="text-sm text-slate-500 mt-1">{say('Buyers register themselves. Check their details before you approve them.')}</p>
      </div>
      {message && <Notice tone="success" onClose={() => setMessage('')}>{message}</Notice>}
      {approve.error && <Notice tone="error">{approve.error.message}</Notice>}
      <DataTable
        data={buyers}
        columns={columns}
        isLoading={isLoading}
        searchText={(buyer) => [buyer.business_name, buyer.name, buyer.phone, buyer.address].join(' ')}
        searchPlaceholder={say('Search business, phone or address')}
        filename="buyers.csv"
      />
      {editing && <BuyerForm buyer={editing} onClose={() => setEditing(null)} onSaved={setMessage} />}
    </div>
  );
};
