import React, { useState } from 'react';
import { useSay } from '../../i18n/say';
import { PaintPicker } from '../../components/common/PaintPicker';
import { Edit3, LocateFixed, LogOut } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ErrorState } from '../../components/common/ErrorState';
import { Notice } from '../../components/common/Notice';
import { ProfilePhoto } from '../../components/common/ProfilePhoto';
import { CardSkeleton } from '../../components/common/Skeletons';
import { Field, inputClass, TextField } from '../../components/forms/Field';
import { Button } from '../../components/ui/button';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { useMyBuyerProfile, useSaveBuyerProfile } from '../../features/accounts/hooks';
import { useLogout } from '../../layouts/PortalLayout';
import { currentPosition } from '../../lib/currentPosition';
import { BUYER_TYPES } from '../../lib/constants';
import { buyerType, knownBuyerType } from '../../lib/buyerType';
import { useAuthStore } from '../../stores/authStore';

export const BuyerAccount: React.FC = () => {
  const say = useSay();
  const user = useAuthStore((state) => state.user);
  const { t, i18n } = useTranslation();
  const logout = useLogout();
  const { data: profile, isLoading, error, refetch } = useMyBuyerProfile();
  const save = useSaveBuyerProfile();
  const locate = useSaveBuyerProfile();
  const [form, setForm] = useState({ business_name: '', business_type: '', gstin: '', address: '' });
  const [editing, setEditing] = useState(false);
  const [locating, setLocating] = useState(false);
  const [message, setMessage] = useState('');
  const [locationError, setLocationError] = useState('');

  if (isLoading) return <div><CardSkeleton count={2} /></div>;
  if (error || !profile || !user) {
    return <div><ErrorState title={say('Could not load your account')} message={error?.message ?? ''} onRetry={() => refetch()} /></div>;
  }

  const openEditor = () => {
    save.reset();
    setForm({
      business_name: profile.business_name,
      business_type: knownBuyerType(profile.business_type) ?? '',
      gstin: profile.gstin ?? '',
      address: profile.address ?? '',
    });
    setEditing(true);
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const addressChanged = form.address.trim() !== (profile.address ?? '');
    save.mutate(
      { ...form, business_name: form.business_name.trim(), address: form.address.trim(), gstin: form.gstin.trim().toUpperCase() },
      {
        onSuccess: () => {
          setEditing(false);
          setMessage(addressChanged
            ? say('Saved. Update the map point below too, so the driver comes to the new address.')
            : say('Your details are saved.'));
        },
      },
    );
  };

  const saveLocation = async () => {
    setLocationError('');
    setLocating(true);
    try {
      const { lat, lng } = await currentPosition();
      await locate.mutateAsync({ business_name: profile.business_name, lat, lng });
      setMessage(say('Your delivery point is saved.'));
    } catch (problem) {
      setLocationError(problem instanceof Error ? problem.message : say('Could not save the location'));
    } finally {
      setLocating(false);
    }
  };

  const missing = <span className="text-amber-700 dark:text-amber-400">{say('Not added')}</span>;
  const card = 'p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800';
  const rows: [string, React.ReactNode][] = [
    [say('Business type'), buyerType(profile.business_type) || missing],
    ['GSTIN', profile.gstin || missing],
    [say('Email'), user.email || missing],
  ];

  return (
    <div className="w-full max-w-5xl mx-auto flex flex-col gap-4">
      <h2 className="text-xl sm:text-2xl font-black">{t('buyer.accountTitle')}</h2>
      {message && <Notice tone="success" onClose={() => setMessage('')}>{message}</Notice>}
      {!profile.approved && <Notice tone="warning">{say('Our team still has to verify your business.')}</Notice>}

      <section className={`${card} flex flex-wrap items-center gap-5`}>
        <ProfilePhoto userId={user.id} name={profile.business_name} isKn={i18n.language === 'kn'} />
        <div className="min-w-0 flex-1">
          <h3 className="text-xl font-black truncate">{profile.business_name}</h3>
          <p className="text-sm text-slate-500">{user.name} · {user.phone}</p>
        </div>
        <Button onClick={openEditor} className="w-full sm:w-auto"><Edit3 className="h-4 w-4 mr-1.5" />{say('Edit details')}</Button>
      </section>

      <div className="grid gap-4 md:grid-cols-2 md:items-start">
        <section className={card}>
          <h3 className="font-black mb-2">{say('Business')}</h3>
          <dl className="text-sm divide-y divide-slate-100 dark:divide-slate-800">
            {rows.map(([label, value]) => (
              <div key={label} className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500">{label}</dt>
                <dd className="font-bold text-right break-all">{value}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className={`${card} space-y-3 text-sm`}>
          <h3 className="font-black text-base">{say('Delivery point')}</h3>
          <p className="font-semibold">{profile.address || missing}</p>
          <p className="text-slate-600 dark:text-slate-400">
            {profile.lat != null
              ? say('The map point is saved. The driver is sent there.')
              : say('The map point is not saved. We cannot plan a delivery without it.')}{' '}
            {say('Stand where your team receives goods, then press the button.')}
          </p>
          {locationError && <Notice tone="error">{locationError}</Notice>}
          <Button variant="outline" onClick={saveLocation} disabled={locating}>
            <LocateFixed className="h-4 w-4 mr-1.5" />
            {locating ? say('Finding you…') : say('Save where I am now')}
          </Button>
        </section>
      </div>

      <section className="rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="mb-3 font-black">{say('Paint of the lorry')}</h3>
        <PaintPicker />
      </section>

      <Button variant="outline" onClick={logout} className="md:self-start h-12 text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700 dark:border-red-900 font-bold">
        <LogOut className="h-4 w-4 mr-2" />
        {say('Log out')}
      </Button>

      <Dialog open={editing} onOpenChange={setEditing}>
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>{say('Edit your details')}</DialogTitle>
            <DialogDescription>{say('To change your phone number, contact our team.')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <TextField label={say('Business name')} required maxLength={160} value={form.business_name} onChange={(business_name) => setForm({ ...form, business_name })} />
            <Field label={say('Business type')}>
              <select value={form.business_type} onChange={(event) => setForm({ ...form, business_type: event.target.value })} className={inputClass}>
                <option value="">{say('Choose…')}</option>
                {[...new Set([...BUYER_TYPES, form.business_type])].filter(Boolean).map((type) => <option key={type} value={type}>{buyerType(type)}</option>)}
              </select>
            </Field>
            <TextField label="GSTIN" maxLength={15} value={form.gstin} onChange={(gstin) => setForm({ ...form, gstin })} hint={say('Leave empty if you do not have one')} />
            <Field label={say('Delivery address')}>
              <textarea
                rows={3}
                required
                minLength={5}
                maxLength={500}
                value={form.address}
                onChange={(event) => setForm({ ...form, address: event.target.value })}
                placeholder={say('Building, street, landmark, PIN code')}
                className={inputClass}
              />
            </Field>
          </div>
          {save.error && <Notice tone="error" className="mt-3">{save.error.message}</Notice>}
          <DialogFooter className="mt-4">
            <Button type="button" variant="outline" onClick={() => setEditing(false)}>{say('Cancel')}</Button>
            <Button type="submit" disabled={save.isPending}>{say('Save')}</Button>
          </DialogFooter>
        </form>
      </Dialog>
    </div>
  );
};
