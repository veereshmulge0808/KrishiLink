import React, { useState } from 'react';
import { PaintPicker } from '../../components/common/PaintPicker';
import { Edit3, LogOut } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ErrorState } from '../../components/common/ErrorState';
import { Notice } from '../../components/common/Notice';
import { ProfilePhoto } from '../../components/common/ProfilePhoto';
import { CardSkeleton } from '../../components/common/Skeletons';
import { TextField } from '../../components/forms/Field';
import { Button } from '../../components/ui/button';
import { Dialog, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { useMyDriverProfile, useSetDuty } from '../../features/accounts/hooks';
import { useLogout } from '../../layouts/PortalLayout';
import { updateMyName } from '../../lib/api';
import { useAuthStore } from '../../stores/authStore';

export const DriverProfile: React.FC = () => {
  const { user, setUser } = useAuthStore();
  const { i18n } = useTranslation();
  const isKn = i18n.language === 'kn';
  const logout = useLogout();
  const { data: profile, isLoading, error, refetch } = useMyDriverProfile();
  const setDuty = useSetDuty();
  const [name, setName] = useState('');
  const [editing, setEditing] = useState(false);
  const [saveError, setSaveError] = useState('');

  if (isLoading) return <CardSkeleton count={2} />;
  if (error || !profile || !user) {
    return <ErrorState title={isKn ? 'ವಿವರ ತೆರೆಯಲಾಗಲಿಲ್ಲ' : 'Could not load your profile'} message={error?.message ?? ''} onRetry={() => refetch()} />;
  }

  const saveName = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaveError('');
    try {
      await updateMyName(name.trim());
      setUser({ ...user, name: name.trim() });
      setEditing(false);
    } catch (problem) {
      setSaveError(problem instanceof Error ? problem.message : 'Could not save');
    }
  };

  const none = isKn ? 'ಇನ್ನೂ ನಿಗದಿಯಾಗಿಲ್ಲ' : 'Not assigned yet';
  const rows: [string, string][] = [
    [isKn ? 'ವಾಹನ' : 'Vehicle', profile.vehicle ? `${profile.vehicle.reg_no} · ${profile.vehicle.type}` : none],
    [isKn ? 'ಸಾಮರ್ಥ್ಯ' : 'Can carry', profile.vehicle ? `${profile.vehicle.capacity_kg.toLocaleString('en-IN')} kg` : '–'],
    [isKn ? 'ಚಾಲನಾ ಪರವಾನಗಿ' : 'Driving licence', profile.licence_no ?? (isKn ? 'ದಾಖಲಾಗಿಲ್ಲ' : 'Not recorded')],
    [isKn ? 'ನಿಮ್ಮ ಹಬ್' : 'Your hub', profile.home_hub_name ?? none],
  ];

  return (
    <div className="flex flex-col gap-4 w-full max-w-5xl mx-auto">
      <section className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-5">
        <ProfilePhoto userId={user.id} name={user.name} isKn={isKn} />
        <div className="min-w-0 flex-1">
          <h2 className="text-xl sm:text-2xl font-black truncate">{user.name}</h2>
          <p className="text-sm text-slate-500">{user.phone}</p>
        </div>
        <Button variant="outline" onClick={() => { setName(user.name); setSaveError(''); setEditing(true); }} className="w-full sm:w-auto font-bold">
          <Edit3 className="h-4 w-4 mr-1.5" />
          {isKn ? 'ಹೆಸರು ಬದಲಿಸಿ' : 'Change name'}
        </Button>
      </section>

      <div className="grid gap-4 md:grid-cols-2 md:items-start">
        <section className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <h3 className="font-black mb-3">{isKn ? 'ವಾಹನ ಮತ್ತು ದಾಖಲೆ' : 'Vehicle and papers'}</h3>
          <dl className="text-sm divide-y divide-slate-100 dark:divide-slate-800">
            {rows.map(([label, value]) => (
              <div key={label} className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500">{label}</dt>
                <dd className="font-bold text-right">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="text-sm text-slate-500 mt-3">
            {isKn ? 'ಇವುಗಳನ್ನು ತಂಡ ನಿರ್ವಹಿಸುತ್ತದೆ. ತಪ್ಪಿದ್ದರೆ ಅವರಿಗೆ ತಿಳಿಸಿ.' : 'The operations team manages these. Tell them if something is wrong.'}
          </p>
        </section>

        <section className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
          <h3 className="font-black">{isKn ? 'ಕೆಲಸದ ಸ್ಥಿತಿ' : 'Duty'}</h3>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {profile.on_duty
              ? isKn ? 'ನೀವು ಕೆಲಸದಲ್ಲಿದ್ದೀರಿ. ತಂಡ ನಿಮಗೆ ಟ್ರಿಪ್ ನೀಡಬಹುದು.' : 'You are on duty. The team can give you trips.'
              : isKn ? 'ನೀವು ಕೆಲಸದಲ್ಲಿಲ್ಲ. ಹೊಸ ಟ್ರಿಪ್ ಬರುವುದಿಲ್ಲ.' : 'You are off duty. You will not get new trips.'}
          </p>
          {setDuty.error && <Notice tone="error">{setDuty.error.message}</Notice>}
          <Button
            onClick={() => setDuty.mutate(!profile.on_duty)}
            disabled={setDuty.isPending}
            variant={profile.on_duty ? 'outline' : 'default'}
            className="w-full h-12 font-bold"
          >
            {profile.on_duty ? (isKn ? 'ಕೆಲಸ ಮುಗಿಸಿ' : 'Go off duty') : isKn ? 'ಕೆಲಸ ಪ್ರಾರಂಭಿಸಿ' : 'Go on duty'}
          </Button>
        </section>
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
        <form onSubmit={saveName}>
          <DialogHeader><DialogTitle>{isKn ? 'ಹೆಸರು ಬದಲಿಸಿ' : 'Change your name'}</DialogTitle></DialogHeader>
          <TextField label={isKn ? 'ಹೆಸರು' : 'Name'} required maxLength={120} value={name} onChange={setName} />
          {saveError && <Notice tone="error" className="mt-3">{saveError}</Notice>}
          <DialogFooter className="mt-4">
            <Button type="button" variant="outline" onClick={() => setEditing(false)}>{isKn ? 'ರದ್ದು' : 'Cancel'}</Button>
            <Button type="submit" disabled={!name.trim()} className="font-bold">{isKn ? 'ಉಳಿಸಿ' : 'Save'}</Button>
          </DialogFooter>
        </form>
      </Dialog>
    </div>
  );
};
