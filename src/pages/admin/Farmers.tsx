import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { useSay } from '../../i18n/say';
import { DataTable, type Column } from '../../components/common/DataTable';
import { ErrorState } from '../../components/common/ErrorState';
import { Notice } from '../../components/common/Notice';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Field, inputClass, TextField } from '../../components/forms/Field';
import { FormDialog } from '../../components/forms/FormDialog';
import { MapPointField, parsePoint, pointText } from '../../components/forms/MapPointField';
import { Button } from '../../components/ui/button';
import { useCreateFarmer, useFarmers, useUpdateFarmer } from '../../features/accounts/hooks';
import { useHubs } from '../../features/hubs/hooks';
import type { FarmerRecord } from '../../lib/api/admin';

const EMPTY = { name: '', phone: '', password: '', village: '', taluk: '', district: '', hub: '', minKg: '20', acres: '', upi: '', point: '' };

const FarmerForm: React.FC<{ farmer?: FarmerRecord; onClose: () => void; onSaved: (message: string) => void }> = ({ farmer, onClose, onSaved }) => {
  const say = useSay();
  const { data: hubs = [] } = useHubs();
  const create = useCreateFarmer();
  const update = useUpdateFarmer();
  const [form, setForm] = useState(farmer ? {
    ...EMPTY,
    name: farmer.name, village: farmer.village ?? '', taluk: farmer.taluk ?? '', district: farmer.district ?? '',
    hub: farmer.nearest_hub_id ?? '', minKg: String(farmer.default_min_kg), acres: String(farmer.land_acres ?? ''),
    upi: farmer.upi_id ?? '', point: pointText(farmer.location),
  } : EMPTY);
  const set = (key: keyof typeof EMPTY) => (value: string) => setForm((all) => ({ ...all, [key]: value }));

  const submit = () => {
    const point = parsePoint(form.point);
    const data = {
      name: form.name.trim(), village: form.village.trim(), taluk: form.taluk.trim(), district: form.district.trim(),
      nearest_hub_id: form.hub || undefined, default_min_kg: Number(form.minKg), upi_id: form.upi.trim(),
      land_acres: form.acres === '' ? undefined : Number(form.acres), lat: point?.lat, lng: point?.lng,
    };
    const done = { onSuccess: () => { onSaved(say('{name} saved.', { name: data.name })); onClose(); } };
    if (farmer) update.mutate({ id: farmer.user_id, ...data }, done);
    else create.mutate({ ...data, phone: form.phone.trim(), password: form.password }, done);
  };

  return (
    <FormDialog
      title={farmer ? farmer.name : say('Add a farmer')}
      description={farmer ? farmer.phone : say('Give the farmer this phone number and password to log in.')}
      submitLabel={say('Save farmer')}
      save={farmer ? update : create}
      disabled={!!form.point && !parsePoint(form.point)}
      onSubmit={submit}
      onClose={onClose}
    >
      <TextField label={say('Name')} required maxLength={120} value={form.name} onChange={set('name')} />
      {!farmer && (
        <div className="grid sm:grid-cols-2 gap-3">
          <TextField label={say('Phone')} type="tel" required value={form.phone} onChange={set('phone')} />
          <TextField label={say('First password')} required minLength={8} autoComplete="off" hint={say('At least 8 characters')} value={form.password} onChange={set('password')} />
        </div>
      )}
      <div className="grid sm:grid-cols-3 gap-3">
        <TextField label={say('Village')} required maxLength={120} value={form.village} onChange={set('village')} />
        <TextField label={say('Taluk')} maxLength={120} value={form.taluk} onChange={set('taluk')} />
        <TextField label={say('District')} maxLength={120} value={form.district} onChange={set('district')} />
      </div>
      <MapPointField value={form.point} onChange={set('point')} />
      <Field label={say('Nearest hub')}>
        <select className={inputClass} value={form.hub} onChange={(event) => set('hub')(event.target.value)}>
          <option value="">{say('Not chosen')}</option>
          {hubs.map((hub) => <option key={hub.id} value={hub.id}>{hub.name}</option>)}
        </select>
      </Field>
      <div className="grid sm:grid-cols-3 gap-3">
        <TextField label={say('Minimum pickup (kg)')} type="number" min={1} max={10000} required value={form.minKg} onChange={set('minKg')} />
        <TextField label={say('Land (acres)')} type="number" min={0} max={9999} step="0.1" value={form.acres} onChange={set('acres')} />
        <TextField label={say('UPI ID')} maxLength={80} placeholder="name@bank" value={form.upi} onChange={set('upi')} />
      </div>
    </FormDialog>
  );
};

export const Farmers: React.FC = () => {
  const say = useSay();
  const { data: farmers = [], isLoading, error, refetch } = useFarmers();
  const approve = useUpdateFarmer();
  const [editing, setEditing] = useState<FarmerRecord | 'new' | null>(null);
  const [message, setMessage] = useState('');

  const columns: Column<FarmerRecord>[] = [
    {
      header: say('Farmer'), accessorKey: 'name', sortable: true,
      cell: (farmer) => <><p className="font-bold">{farmer.name}</p><p className="text-xs text-slate-500">{farmer.phone}</p></>,
    },
    {
      header: say('Village'), accessorKey: 'village', sortable: true,
      cell: (farmer) => (
        <>
          <p>{farmer.village || say('Not given')}</p>
          <p className="text-xs text-slate-500">{[farmer.taluk, farmer.district].filter(Boolean).join(', ')}</p>
          {!farmer.location && <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">{say('No map position')}</p>}
        </>
      ),
    },
    { header: say('Nearest hub'), accessorKey: 'nearest_hub_name', sortable: true },
    { header: say('Minimum pickup'), accessorKey: 'default_min_kg', sortable: true, cell: (farmer) => `${farmer.default_min_kg} kg` },
    { header: say('UPI ID'), accessorKey: 'upi_id', cell: (farmer) => farmer.upi_id || <span className="text-amber-700 dark:text-amber-400">{say('Missing')}</span> },
    {
      header: say('Account'), accessorKey: 'approved', sortable: true,
      cell: (farmer) => <StatusBadge status={farmer.approved ? say('Approved') : say('Waiting for approval')} variant={farmer.approved ? 'success' : 'warning'} />,
    },
    {
      header: '',
      cell: (farmer) => (
        <div className="flex justify-end gap-2">
          {!farmer.approved && (
            <Button size="sm" disabled={approve.isPending} onClick={() => approve.mutate({ id: farmer.user_id, approved: true }, { onSuccess: () => setMessage(say('{name} approved.', { name: farmer.name })) })}>{say('Approve')}</Button>
          )}
          <Button size="sm" variant="outline" onClick={() => setEditing(farmer)}>{say('Edit')}</Button>
        </div>
      ),
    },
  ];

  if (error && farmers.length === 0) return <ErrorState title={say('Could not load farmers')} message={error.message} onRetry={() => refetch()} />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-black">{say('Farmers')}</h2>
          <p className="text-sm text-slate-500 mt-1">{say('Each farmer needs a map position for collection and a UPI ID for payment.')}</p>
        </div>
        <Button onClick={() => setEditing('new')}><Plus className="h-4 w-4 mr-1.5" />{say('Add farmer')}</Button>
      </div>
      {message && <Notice tone="success" onClose={() => setMessage('')}>{message}</Notice>}
      {approve.error && <Notice tone="error">{approve.error.message}</Notice>}
      <DataTable
        data={farmers}
        columns={columns}
        isLoading={isLoading}
        searchText={(farmer) => [farmer.name, farmer.phone, farmer.village, farmer.taluk].join(' ')}
        searchPlaceholder={say('Search name, phone or village')}
        filename="farmers.csv"
      />
      {editing && <FarmerForm farmer={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} onSaved={setMessage} />}
    </div>
  );
};
