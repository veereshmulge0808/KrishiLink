import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { type Text, useSay } from '../../i18n/say';
import { ErrorState } from '../../components/common/ErrorState';
import { Notice } from '../../components/common/Notice';
import { TableSkeleton } from '../../components/common/Skeletons';
import { CropIcon } from '../../components/crop/CropIcon';
import { Field, inputClass, TextField } from '../../components/forms/Field';
import { FormDialog } from '../../components/forms/FormDialog';
import { Button } from '../../components/ui/button';
import { useCreateCrop, useCrops } from '../../features/catalog/hooks';
import { useSettings, useUpdateSettings } from '../../features/pricing/hooks';
import type { BusinessSettings } from '../../lib/api/admin';
import { Crop } from '../../types';

interface Rule {
  key: keyof BusinessSettings;
  label: Text;
  hint: Text;
  type: 'time' | 'number' | 'text';
  min?: number;
  max?: number;
  step?: string;
}

const GROUPS: { title: Text; rules: Rule[] }[] = [
  {
    title: 'Daily deadlines',
    rules: [
      { key: 'listing_cutoff_time', label: 'Farmers list their harvest by', hint: 'For collection on the next day', type: 'time' },
      { key: 'order_cutoff_time', label: 'Buyers order by', hint: 'Later orders are delivered one day later', type: 'time' },
    ],
  },
  {
    title: 'Money',
    rules: [
      { key: 'commission_pct', label: 'Commission (%)', hint: 'Taken from the farmer’s produce value', type: 'number', min: 0, max: 40, step: '0.1' },
      { key: 'logistics_share_pct', label: 'Transport share (%)', hint: 'Taken from the farmer’s produce value', type: 'number', min: 0, max: 40, step: '0.1' },
      { key: 'delivery_fee_per_kg', label: 'Fee for small orders (₹ per kg)', hint: 'Service and delivery, added to the buyer’s bill', type: 'number', min: 0, max: 100, step: '0.05' },
      { key: 'bulk_from_kg', label: 'A bulk order starts at (kg)', hint: 'The weight of the whole order', type: 'number', min: 1, max: 100000 },
      { key: 'bulk_fee_per_kg', label: 'Fee for bulk orders (₹ per kg)', hint: 'For every kilogram of the order', type: 'number', min: 0, max: 100, step: '0.05' },
      { key: 'large_from_kg', label: 'A large order starts at (kg)', hint: 'The weight of the whole order', type: 'number', min: 1, max: 100000 },
      { key: 'large_fee_per_kg', label: 'Fee for large orders (₹ per kg)', hint: 'For every kilogram of the order', type: 'number', min: 0, max: 100, step: '0.05' },
      { key: 'payment_upi_id', label: 'Your UPI ID', hint: 'Buyers see this when they pay for an order', type: 'text' },
    ],
  },
  {
    title: 'Collection and weighing',
    rules: [
      { key: 'default_farmer_threshold_kg', label: 'Minimum pickup for new farmers (kg)', hint: 'Farmers can change it for themselves', type: 'number', min: 1, max: 10000 },
      { key: 'min_route_payload_kg', label: 'Smallest useful load (kg)', hint: 'Plan routes warns about lighter loads', type: 'number', min: 0, max: 20000 },
      { key: 'variance_tolerance_pct', label: 'Weight difference allowed (%)', hint: 'Between the driver’s scale and the hub’s scale', type: 'number', min: 0, max: 50, step: '0.1' },
      { key: 'farmer_wait_minutes', label: 'Waiting time at a farm (minutes)', hint: 'Shown to drivers', type: 'number', min: 0, max: 120 },
      { key: 'arrival_geofence_m', label: 'Arrival distance (metres)', hint: 'How close a driver must be to count as arrived', type: 'number', min: 20, max: 5000 },
    ],
  },
];
const ALL_RULES = GROUPS.flatMap((group) => group.rules);
const CATEGORIES: Record<Crop['category'], Text> = { fruit_veg: 'Fruit vegetables', roots: 'Roots', leafy: 'Leafy greens', gourds: 'Gourds', herbs: 'Herbs' };

const RulesForm: React.FC<{ settings: BusinessSettings }> = ({ settings }) => {
  const say = useSay();
  const save = useUpdateSettings();
  const [form, setForm] = useState(() => Object.fromEntries(ALL_RULES.map(({ key }) => [key, String(settings[key] ?? '')])));
  const changed = ALL_RULES.filter(({ key }) => form[key] !== String(settings[key] ?? ''));

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    save.mutate(Object.fromEntries(changed.map(({ key, type }) => [key, type === 'number' ? Number(form[key]) : form[key].trim()])));
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3 items-start">
        {GROUPS.map((group) => (
          <fieldset key={group.title} className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <legend className="float-left font-black mb-3">{say(group.title)}</legend>
            <div className="clear-both space-y-4">
              {group.rules.map(({ key, ...rule }) => (
                <TextField key={key} {...rule} label={say(rule.label)} hint={say(rule.hint)} required={rule.type !== 'text'} value={form[key]} onChange={(value) => setForm((all) => ({ ...all, [key]: value }))} />
              ))}
            </div>
          </fieldset>
        ))}
      </div>
      {save.error && <Notice tone="error">{save.error.message}</Notice>}
      {save.isSuccess && changed.length === 0 && <Notice tone="success">{say('Rules saved. They apply from now on.')}</Notice>}
      <Button type="submit" disabled={changed.length === 0 || save.isPending}>{say('Save rules')}</Button>
    </form>
  );
};

const CropForm: React.FC<{ onClose: () => void; onSaved: (message: string) => void }> = ({ onClose, onSaved }) => {
  const say = useSay();
  const create = useCreateCrop();
  const [form, setForm] = useState({ en: '', kn: '', category: 'fruit_veg', minOrder: '5', days: '3', low: '', high: '', organic: false });
  const set = (key: keyof typeof form) => (value: string) => setForm((all) => ({ ...all, [key]: value }));
  const badRange = !!form.low && !!form.high && Number(form.high) < Number(form.low);
  return (
    <FormDialog
      title={say('Add a crop')}
      description={say('Farmers can list it and buyers can order it straight away. The price model does not cover new crops, so set their price yourself.')}
      submitLabel={say('Add crop')}
      save={create}
      disabled={badRange}
      onSubmit={() => create.mutate(
        {
          name_en: form.en.trim(), name_kn: form.kn.trim(), category: form.category as Crop['category'], is_organic: form.organic,
          min_order_kg: Number(form.minOrder), shelf_life_hours: Math.round(Number(form.days) * 24), price_low: Number(form.low), price_high: Number(form.high),
        },
        { onSuccess: () => { onSaved(say('{name} added.', { name: form.en.trim() })); onClose(); } },
      )}
      onClose={onClose}
    >
      <div className="grid sm:grid-cols-2 gap-3">
        <TextField label={say('Name in English')} required minLength={2} maxLength={80} value={form.en} onChange={set('en')} />
        <TextField label={say('Name in Kannada')} required maxLength={80} value={form.kn} onChange={set('kn')} />
      </div>
      <div className="grid sm:grid-cols-3 gap-3">
        <Field label={say('Group')}>
          <select className={inputClass} value={form.category} onChange={(event) => set('category')(event.target.value)}>
            {Object.entries(CATEGORIES).map(([key, label]) => <option key={key} value={key}>{say(label)}</option>)}
          </select>
        </Field>
        <TextField label={say('Smallest order (kg)')} type="number" required min={1} max={10000} value={form.minOrder} onChange={set('minOrder')} />
        <TextField label={say('Stays fresh (days)')} type="number" required min={0.5} max={90} step="0.5" value={form.days} onChange={set('days')} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <TextField label={say('Lowest price (₹ per kg)')} type="number" required min={0.5} step="0.01" value={form.low} onChange={set('low')} />
        <TextField label={say('Highest price (₹ per kg)')} type="number" required min={0.5} step="0.01" value={form.high} onChange={set('high')} />
      </div>
      {badRange && <Notice tone="warning">{say('The highest price must not be below the lowest price.')}</Notice>}
      <label className="flex items-center gap-2 text-sm font-semibold">
        <input type="checkbox" checked={form.organic} onChange={(event) => setForm((all) => ({ ...all, organic: event.target.checked }))} className="h-4 w-4 accent-primary" />
        {say('Grown organically')}
      </label>
    </FormDialog>
  );
};

export const Settings: React.FC = () => {
  const say = useSay();
  const settings = useSettings();
  const { data: crops = [] } = useCrops();
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useState('');

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-black">{say('Settings')}</h2>
        <p className="text-sm text-slate-500 mt-1">{say('Business rules for all farmers, buyers and drivers.')}</p>
      </div>

      {settings.data
        ? <RulesForm settings={settings.data} />
        : settings.error
          ? <ErrorState title={say('Could not load the rules')} message={settings.error.message} onRetry={() => settings.refetch()} />
          : <TableSkeleton rows={4} />}

      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <div className="p-5 flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-black">{say('Crops')} ({crops.length})</h3>
          <Button size="sm" onClick={() => setAdding(true)}><Plus className="h-4 w-4 mr-1.5" />{say('Add crop')}</Button>
        </div>
        {message && <Notice tone="success" className="mx-5 mb-4" onClose={() => setMessage('')}>{message}</Notice>}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-slate-500 border-y border-slate-200 dark:border-slate-800">
              <tr>{[say('Crop'), say('Kannada'), say('Group'), say('Smallest order'), say('Stays fresh')].map((label) => <th key={label} className="px-5 py-3 font-bold">{label}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {crops.map((crop) => (
                <tr key={crop.id}>
                  <td className="px-5 py-3 font-bold">
                    <span className="flex items-center gap-3"><CropIcon name={crop.name_en} size="sm" />{crop.name_en}{crop.is_organic && ` (${say('organic')})`}</span>
                  </td>
                  <td className="px-5 py-3">{crop.name_kn}</td>
                  <td className="px-5 py-3">{say(CATEGORIES[crop.category])}</td>
                  <td className="px-5 py-3">{crop.min_order_kg} kg</td>
                  <td className="px-5 py-3">{say('{n} days', { n: crop.shelf_life_days })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {adding && <CropForm onClose={() => setAdding(false)} onSaved={setMessage} />}
    </div>
  );
};
