import React, { useState } from 'react';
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
import { formatPaiseToRupees } from '../../lib/format';

const BuyerForm: React.FC<{ buyer: BuyerRecord; onClose: () => void; onSaved: (message: string) => void }> = ({ buyer, onClose, onSaved }) => {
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
      { onSuccess: () => { onSaved(`${name.trim()} saved.`); onClose(); } },
    );
  };

  return (
    <FormDialog title={buyer.business_name} description={`${buyer.name} · ${buyer.phone}`} submitLabel="Save buyer" save={update} disabled={!!point && !parsePoint(point)} onSubmit={submit} onClose={onClose}>
      <TextField label="Business name" required maxLength={160} value={name} onChange={setName} />
      <TextField label="Delivery address" maxLength={500} value={address} onChange={setAddress} />
      <MapPointField value={point} onChange={setPoint} />
      <Field label="Delivered from">
        <select className={inputClass} value={hub} onChange={(event) => setHub(event.target.value)}>
          <option value="">Not chosen</option>
          {hubs.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </Field>
    </FormDialog>
  );
};

export const Buyers: React.FC = () => {
  const { data: buyers = [], isLoading, error, refetch } = useBuyers();
  const approve = useUpdateBuyer();
  const [editing, setEditing] = useState<BuyerRecord | null>(null);
  const [message, setMessage] = useState('');

  const columns: Column<BuyerRecord>[] = [
    {
      header: 'Business', accessorKey: 'business_name', sortable: true,
      cell: (buyer) => (
        <>
          <p className="font-bold">{buyer.business_name}</p>
          <p className="text-xs text-slate-500">{[buyer.business_type, buyer.gstin && `GSTIN ${buyer.gstin}`].filter(Boolean).join(' · ')}</p>
        </>
      ),
    },
    { header: 'Contact', accessorKey: 'phone', cell: (buyer) => <><p>{buyer.name}</p><p className="text-xs text-slate-500">{buyer.phone}</p></> },
    {
      header: 'Delivery address', accessorKey: 'address',
      cell: (buyer) => (
        <div className="max-w-xs">
          <p className="line-clamp-2">{buyer.address || 'Not given'}</p>
          {!buyer.location && <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">No map position</p>}
        </div>
      ),
    },
    { header: 'Delivered from', accessorKey: 'delivery_hub_name', sortable: true },
    { header: 'Unpaid', accessorKey: 'credit_due', sortable: true, cell: (buyer) => formatPaiseToRupees(buyer.credit_due) },
    {
      header: 'Account', accessorKey: 'approved', sortable: true,
      cell: (buyer) => <StatusBadge status={buyer.approved ? 'Approved' : 'Waiting for approval'} variant={buyer.approved ? 'success' : 'warning'} />,
    },
    {
      header: '',
      cell: (buyer) => (
        <div className="flex justify-end gap-2">
          {!buyer.approved && (
            <Button size="sm" disabled={approve.isPending} onClick={() => approve.mutate({ id: buyer.user_id, approved: true }, { onSuccess: () => setMessage(`${buyer.business_name} approved.`) })}>Approve</Button>
          )}
          <Button size="sm" variant="outline" onClick={() => setEditing(buyer)}>Edit</Button>
        </div>
      ),
    },
  ];

  if (error && buyers.length === 0) return <ErrorState title="Could not load buyers" message={error.message} onRetry={() => refetch()} />;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-black tracking-tight">Buyers</h2>
        <p className="text-sm text-slate-500 mt-1">Buyers register themselves. Check their details before you approve them.</p>
      </div>
      {message && <Notice tone="success" onClose={() => setMessage('')}>{message}</Notice>}
      {approve.error && <Notice tone="error">{approve.error.message}</Notice>}
      <DataTable
        data={buyers}
        columns={columns}
        isLoading={isLoading}
        searchText={(buyer) => [buyer.business_name, buyer.name, buyer.phone, buyer.address].join(' ')}
        searchPlaceholder="Search business, phone or address"
        filename="buyers.csv"
      />
      {editing && <BuyerForm buyer={editing} onClose={() => setEditing(null)} onSaved={setMessage} />}
    </div>
  );
};
