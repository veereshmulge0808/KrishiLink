import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { DataTable, type Column } from '../../components/common/DataTable';
import { ErrorState } from '../../components/common/ErrorState';
import { Notice } from '../../components/common/Notice';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Field, inputClass, TextField } from '../../components/forms/Field';
import { FormDialog } from '../../components/forms/FormDialog';
import { Button } from '../../components/ui/button';
import { useCreateDriver, useCreateVehicle, useDrivers, useUpdateDriver, useVehicles } from '../../features/accounts/hooks';
import { useHubs } from '../../features/hubs/hooks';
import type { DriverRecord } from '../../lib/api/admin';

interface FormProps {
  onClose: () => void;
  onSaved: (message: string) => void;
}

const DriverForm: React.FC<FormProps & { driver?: DriverRecord }> = ({ driver, onClose, onSaved }) => {
  const { data: hubs = [] } = useHubs();
  const { data: vehicles = [] } = useVehicles();
  const create = useCreateDriver();
  const update = useUpdateDriver();
  const [name, setName] = useState(driver?.name ?? '');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [licence, setLicence] = useState(driver?.licence_no ?? '');
  const [vehicle, setVehicle] = useState(driver?.vehicle_id ?? '');
  const [hub, setHub] = useState(driver?.home_hub_id ?? '');
  const [active, setActive] = useState(driver?.is_active ?? true);

  const submit = () => {
    const data = { name: name.trim(), licence_no: licence.trim(), vehicle_id: vehicle || null, home_hub_id: hub || null };
    const done = { onSuccess: () => { onSaved(`${data.name} saved.`); onClose(); } };
    if (driver) update.mutate({ id: driver.user_id, ...data, is_active: active }, done);
    else create.mutate({ ...data, phone: phone.trim(), password }, done);
  };

  return (
    <FormDialog
      title={driver ? driver.name : 'Add a driver'}
      description={driver ? driver.phone : 'Give the driver this phone number and password to log in.'}
      submitLabel="Save driver"
      save={driver ? update : create}
      onSubmit={submit}
      onClose={onClose}
    >
      <TextField label="Name" required maxLength={120} value={name} onChange={setName} />
      {!driver && (
        <div className="grid sm:grid-cols-2 gap-3">
          <TextField label="Phone" type="tel" required value={phone} onChange={setPhone} />
          <TextField label="First password" required minLength={8} autoComplete="off" hint="At least 8 characters" value={password} onChange={setPassword} />
        </div>
      )}
      <TextField label="Driving licence number" required minLength={5} maxLength={30} value={licence} onChange={setLicence} />
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Vehicle">
          <select className={inputClass} value={vehicle} onChange={(event) => setVehicle(event.target.value)}>
            <option value="">None</option>
            {vehicles.map((item) => <option key={item.id} value={item.id}>{item.reg_no} ({item.capacity_kg} kg)</option>)}
          </select>
        </Field>
        <Field label="Home hub">
          <select className={inputClass} value={hub} onChange={(event) => setHub(event.target.value)}>
            <option value="">None</option>
            {hubs.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </Field>
      </div>
      {driver && (
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} className="h-4 w-4 accent-primary" />
          This driver can log in
        </label>
      )}
    </FormDialog>
  );
};

const VehicleForm: React.FC<FormProps> = ({ onClose, onSaved }) => {
  const create = useCreateVehicle();
  const [regNo, setRegNo] = useState('');
  const [type, setType] = useState('');
  const [capacity, setCapacity] = useState('');
  const [ownership, setOwnership] = useState<'own' | 'rent'>('rent');
  const submit = () => create.mutate(
    { reg_no: regNo.trim().toUpperCase(), type: type.trim(), capacity_kg: Number(capacity), ownership },
    { onSuccess: () => { onSaved(`Vehicle ${regNo.trim().toUpperCase()} added. Now give it to a driver.`); onClose(); } },
  );
  return (
    <FormDialog title="Add a vehicle" submitLabel="Save vehicle" save={create} onSubmit={submit} onClose={onClose}>
      <TextField label="Registration number" required minLength={4} maxLength={20} placeholder="KA-07-AB-1234" value={regNo} onChange={setRegNo} />
      <div className="grid sm:grid-cols-2 gap-3">
        <TextField label="Kind of vehicle" required maxLength={40} placeholder="Tata Ace" value={type} onChange={setType} />
        <TextField label="Load limit (kg)" type="number" required min={1} max={50000} value={capacity} onChange={setCapacity} />
      </div>
      <Field label="Ownership">
        <select className={inputClass} value={ownership} onChange={(event) => setOwnership(event.target.value as 'own' | 'rent')}>
          <option value="rent">Rented</option>
          <option value="own">Our own</option>
        </select>
      </Field>
    </FormDialog>
  );
};

export const Drivers: React.FC = () => {
  const { data: drivers = [], isLoading, error, refetch } = useDrivers();
  const [editing, setEditing] = useState<DriverRecord | 'new' | 'vehicle' | null>(null);
  const [message, setMessage] = useState('');

  const columns: Column<DriverRecord>[] = [
    { header: 'Driver', accessorKey: 'name', sortable: true, cell: (driver) => <><p className="font-bold">{driver.name}</p><p className="text-xs text-slate-500">{driver.phone}</p></> },
    {
      header: 'Vehicle',
      cell: (driver) => (driver.vehicle
        ? <><p className="font-semibold">{driver.vehicle.reg_no}</p><p className="text-xs text-slate-500">{driver.vehicle.type}, {driver.vehicle.capacity_kg} kg</p></>
        : <span className="font-semibold text-amber-700 dark:text-amber-400">No vehicle</span>),
    },
    { header: 'Licence', accessorKey: 'licence_no' },
    { header: 'Home hub', accessorKey: 'home_hub_name', sortable: true },
    {
      header: 'Status', accessorKey: 'on_duty', sortable: true,
      cell: (driver) => (driver.is_active
        ? <StatusBadge status={driver.on_duty ? 'On duty' : 'Off duty'} variant={driver.on_duty ? 'success' : 'neutral'} />
        : <StatusBadge status="Login blocked" variant="danger" />),
    },
    { header: '', cell: (driver) => <div className="text-right"><Button size="sm" variant="outline" onClick={() => setEditing(driver)}>Edit</Button></div> },
  ];

  if (error && drivers.length === 0) return <ErrorState title="Could not load drivers" message={error.message} onRetry={() => refetch()} />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-black tracking-tight">Drivers and vehicles</h2>
          <p className="text-sm text-slate-500 mt-1">Drivers switch their duty on in their own app. Only drivers on duty with a vehicle can get a trip.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setEditing('vehicle')}><Plus className="h-4 w-4 mr-1.5" />Add vehicle</Button>
          <Button onClick={() => setEditing('new')}><Plus className="h-4 w-4 mr-1.5" />Add driver</Button>
        </div>
      </div>
      {message && <Notice tone="success" onClose={() => setMessage('')}>{message}</Notice>}
      <DataTable
        data={drivers}
        columns={columns}
        isLoading={isLoading}
        searchText={(driver) => [driver.name, driver.phone, driver.vehicle?.reg_no].join(' ')}
        searchPlaceholder="Search name, phone or vehicle"
        filename="drivers.csv"
      />
      {editing === 'vehicle' && <VehicleForm onClose={() => setEditing(null)} onSaved={setMessage} />}
      {editing && editing !== 'vehicle' && <DriverForm driver={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} onSaved={setMessage} />}
    </div>
  );
};
