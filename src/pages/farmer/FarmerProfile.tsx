import React, { useState } from 'react';
import { PaintPicker } from '../../components/common/PaintPicker';
import { Link } from 'react-router-dom';
import { Edit3, LocateFixed, LogOut } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Notice } from '../../components/common/Notice';
import { ProfilePhoto } from '../../components/common/ProfilePhoto';
import { CardSkeleton } from '../../components/common/Skeletons';
import { ErrorState } from '../../components/common/ErrorState';
import { TextField } from '../../components/forms/Field';
import { Button } from '../../components/ui/button';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { useMyFarmerProfile, useSaveFarmerProfile } from '../../features/accounts/hooks';
import { useLogout } from '../../layouts/PortalLayout';
import { currentPosition } from '../../lib/currentPosition';
import { useAuthStore } from '../../stores/authStore';

const EMPTY_FORM = { name: '', village: '', taluk: '', district: '', land_acres: '', upi_id: '' };

export const FarmerProfile: React.FC = () => {
  const { user, setUser } = useAuthStore();
  const { i18n } = useTranslation();
  const isKn = i18n.language === 'kn';
  const logout = useLogout();
  const { data: profile, isLoading, error, refetch } = useMyFarmerProfile();
  const save = useSaveFarmerProfile();
  const locate = useSaveFarmerProfile();

  const [form, setForm] = useState(EMPTY_FORM);
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState('');
  const [locationError, setLocationError] = useState('');
  const [locating, setLocating] = useState(false);

  if (isLoading) return <CardSkeleton count={2} />;
  if (error || !profile || !user) {
    return <ErrorState title={isKn ? 'ವಿವರ ತೆರೆಯಲಾಗಲಿಲ್ಲ' : 'Could not load your profile'} message={error?.message ?? ''} onRetry={() => refetch()} />;
  }

  const openEditor = () => {
    save.reset();
    setForm({
      name: user.name,
      village: profile.village ?? '',
      taluk: profile.taluk ?? '',
      district: profile.district ?? '',
      land_acres: profile.land_acres?.toString() ?? '',
      upi_id: profile.upi_id ?? '',
    });
    setEditing(true);
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const { land_acres, ...text } = form;
    save.mutate(
      { ...text, upi_id: text.upi_id.trim(), ...(land_acres !== '' && { land_acres: Number(land_acres) }) },
      {
        onSuccess: () => {
          setUser({ ...user, name: form.name.trim() });
          setEditing(false);
          setMessage(isKn ? 'ವಿವರ ಉಳಿಸಲಾಗಿದೆ.' : 'Your details are saved.');
        },
      },
    );
  };

  const saveLocation = async () => {
    setLocationError('');
    setLocating(true);
    try {
      const { lat, lng } = await currentPosition();
      await locate.mutateAsync({ lat, lng });
      setMessage(isKn ? 'ತೋಟದ ಸ್ಥಳ ಉಳಿಸಲಾಗಿದೆ.' : 'Your farm location is saved.');
    } catch (problem) {
      setLocationError(problem instanceof Error ? problem.message : 'Could not save the location');
    } finally {
      setLocating(false);
    }
  };

  const missing = <span className="text-amber-700 dark:text-amber-400">{isKn ? 'ನಮೂದಿಸಿಲ್ಲ' : 'Not added'}</span>;
  const hasLocation = profile.lat != null && profile.lng != null;
  const field = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (value: string) => setForm({ ...form, [key]: value }),
  });

  const rows: [string, React.ReactNode][] = [
    [isKn ? 'ಗ್ರಾಮ' : 'Village', profile.village || missing],
    [isKn ? 'ತಾಲೂಕು, ಜಿಲ್ಲೆ' : 'Taluk, district', [profile.taluk, profile.district].filter(Boolean).join(', ') || missing],
    [isKn ? 'ಜಮೀನು' : 'Land', profile.land_acres != null ? `${profile.land_acres} ${isKn ? 'ಎಕರೆ' : 'acres'}` : missing],
    [isKn ? 'ನಿಮ್ಮ ಹಬ್' : 'Your hub', profile.nearest_hub_name || (isKn ? 'ಇನ್ನೂ ನಿಗದಿಯಾಗಿಲ್ಲ' : 'Not assigned yet')],
    [
      isKn ? 'ಕನಿಷ್ಠ ಪಿಕಪ್ ತೂಕ' : 'Minimum pickup weight',
      <Link to="/farmer/threshold" className="text-emerald-700 dark:text-emerald-400 underline underline-offset-2">
        {profile.default_min_kg} kg · {isKn ? 'ಬದಲಿಸಿ' : 'change'}
      </Link>,
    ],
  ];

  return (
    <div className="flex flex-col gap-4 w-full max-w-5xl mx-auto">
      {message && <Notice tone="success" onClose={() => setMessage('')}>{message}</Notice>}
      {!profile.approved && (
        <Notice tone="warning">
          {isKn ? 'ನಿಮ್ಮ ಖಾತೆ ಪರಿಶೀಲನೆಯಲ್ಲಿದೆ.' : 'Our team still has to verify your account.'}
        </Notice>
      )}

      <section className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-5">
        <ProfilePhoto userId={user.id} name={user.name} isKn={isKn} />
        <div className="min-w-0 flex-1">
          <h2 className="text-xl sm:text-2xl font-black truncate">{user.name}</h2>
          <p className="text-sm text-slate-500">{user.phone}</p>
        </div>
        <Button onClick={openEditor} className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-700 text-white font-bold">
          <Edit3 className="h-4 w-4 mr-1.5" />
          {isKn ? 'ತಿದ್ದುಪಡಿ' : 'Edit details'}
        </Button>
      </section>

      <div className="grid gap-4 md:grid-cols-2 md:items-start">
        <section className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <h3 className="font-black mb-3">{isKn ? 'ನಿಮ್ಮ ತೋಟ' : 'Your farm'}</h3>
          <dl className="text-sm divide-y divide-slate-100 dark:divide-slate-800">
            {rows.map(([label, value]) => (
              <div key={label} className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500">{label}</dt>
                <dd className="font-bold text-right">{value}</dd>
              </div>
            ))}
          </dl>
        </section>

        <div className="flex flex-col gap-4">
          <section className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <h3 className="font-black">{isKn ? 'ತೋಟದ ಸ್ಥಳ' : 'Farm location'}</h3>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {hasLocation
                ? isKn ? 'ಸ್ಥಳ ದಾಖಲಾಗಿದೆ. ವಾಹನ ಇಲ್ಲಿಗೇ ಬರುತ್ತದೆ.' : 'Saved. The vehicle is sent to this point.'
                : isKn ? 'ಸ್ಥಳ ದಾಖಲಾಗುವವರೆಗೆ ವಾಹನ ಕಳುಹಿಸಲು ಆಗುವುದಿಲ್ಲ.' : 'We cannot send a vehicle until this is saved.'}
              {' '}
              {isKn ? 'ತೋಟದಲ್ಲಿ ನಿಂತು ಈ ಬಟನ್ ಒತ್ತಿ.' : 'Stand at your pickup point, then press the button.'}
            </p>
            {locationError && <Notice tone="error">{locationError}</Notice>}
            <Button variant="outline" onClick={saveLocation} disabled={locating} className="font-bold">
              <LocateFixed className="h-4 w-4 mr-1.5" />
              {locating
                ? isKn ? 'ಹುಡುಕುತ್ತಿದೆ…' : 'Finding you…'
                : isKn ? 'ಈಗಿನ ಸ್ಥಳ ಉಳಿಸಿ' : 'Save where I am now'}
            </Button>
          </section>

          <section className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
            <h3 className="font-black">{isKn ? 'ಹಣ ಬರುವ UPI ID' : 'UPI ID for your payments'}</h3>
            <p className="font-mono font-bold break-all">{profile.upi_id || missing}</p>
            <p className="text-sm text-slate-500">
              {isKn ? 'ಸರಿಯಾಗಿದೆಯೇ ಎಂದು ಪರಿಶೀಲಿಸಿ. ನಿಮ್ಮ ಹಣ ಇಲ್ಲಿಗೆ ಬರುತ್ತದೆ.' : 'Check it carefully. Your money is sent here.'}
            </p>
          </section>
        </div>
      </div>

      <section className="rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="mb-3 font-black">{isKn ? 'ಲಾರಿಯ ಬಣ್ಣ' : 'Paint of the lorry'}</h3>
        <PaintPicker />
      </section>

      <Button variant="outline" onClick={logout} className="md:self-start text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700 dark:border-red-900 font-bold h-12">
        <LogOut className="h-4 w-4 mr-2" />
        {isKn ? 'ಲಾಗ್ ಔಟ್' : 'Log out'}
      </Button>

      <Dialog open={editing} onOpenChange={setEditing}>
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>{isKn ? 'ವಿವರ ತಿದ್ದುಪಡಿ' : 'Edit your details'}</DialogTitle>
            <DialogDescription>
              {isKn ? 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಬದಲಿಸಲು ನಮ್ಮ ತಂಡವನ್ನು ಸಂಪರ್ಕಿಸಿ.' : 'To change your phone number, contact our team.'}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField label={isKn ? 'ಹೆಸರು' : 'Name'} required maxLength={120} className="sm:col-span-2" {...field('name')} />
            <TextField label={isKn ? 'ಗ್ರಾಮ' : 'Village'} required maxLength={120} {...field('village')} />
            <TextField label={isKn ? 'ತಾಲೂಕು' : 'Taluk'} maxLength={120} {...field('taluk')} />
            <TextField label={isKn ? 'ಜಿಲ್ಲೆ' : 'District'} maxLength={120} {...field('district')} />
            <TextField label={isKn ? 'ಜಮೀನು (ಎಕರೆ)' : 'Land (acres)'} type="number" min={0} step="0.1" {...field('land_acres')} />
            <TextField label="UPI ID" placeholder="name@bank" maxLength={80} className="sm:col-span-2" autoCapitalize="none" {...field('upi_id')} />
          </div>
          {save.error && <Notice tone="error" className="mt-3">{save.error.message}</Notice>}
          <DialogFooter className="mt-4">
            <Button type="button" variant="outline" onClick={() => setEditing(false)}>{isKn ? 'ರದ್ದು' : 'Cancel'}</Button>
            <Button type="submit" disabled={save.isPending} className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold">
              {isKn ? 'ಉಳಿಸಿ' : 'Save'}
            </Button>
          </DialogFooter>
        </form>
      </Dialog>
    </div>
  );
};
