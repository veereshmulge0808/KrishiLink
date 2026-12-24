import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff, ShoppingBag, Sprout, Truck, Shield } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { LanguageSwitch } from '../../components/common/LanguageSwitch';
import { Logo } from '../../components/common/Logo';
import { TripScene } from '../../components/road/TripScene';
import { Notice } from '../../components/common/Notice';
import { Field, inputClass, TextField } from '../../components/forms/Field';
import { PhoneInput } from '../../components/forms/PhoneInput';
import { Button } from '../../components/ui/button';
import { API_DEMO_MODE, requestApi } from '../../lib/api/client';
import { BUYER_TYPES } from '../../lib/constants';
import { buyerType } from '../../lib/buyerType';
import { useAuthStore, type AuthSession } from '../../stores/authStore';
import { Role } from '../../types';

const dashboardPath = (role: Role) => (role === 'hub_staff' ? '/admin/hubs' : `/${role}`);
const MIN_PASSWORD = 8;
const EMPTY = { name: '', phone: '', password: '', business_type: BUYER_TYPES[0] as string, address: '', village: '', taluk: '' };

const PasswordInput: React.FC<{ value: string; onChange: (value: string) => void; isNew?: boolean; isKn: boolean }> = ({ value, onChange, isNew, isKn }) => {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input
        type={visible ? 'text' : 'password'}
        required
        minLength={isNew ? MIN_PASSWORD : undefined}
        autoComplete={isNew ? 'new-password' : 'current-password'}
        aria-label={isKn ? 'ಪಾಸ್‌ವರ್ಡ್' : 'Password'}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={`${inputClass} pr-12`}
      />
      <button
        type="button"
        onClick={() => setVisible(!visible)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        className="absolute inset-y-0 right-0 px-3 text-slate-500"
      >
        {visible ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
      </button>
    </div>
  );
};

export const Login: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const queries = useQueryClient();
  const [searchParams] = useSearchParams();
  const { i18n } = useTranslation();
  const isKn = i18n.language === 'kn';
  const { acceptSession, fetchCurrentUser, loginWithPhone, switchDemoRole } = useAuthStore();

  const [mode, setMode] = useState<'login' | 'register'>(searchParams.get('mode') === 'register' ? 'register' : 'login');
  const [role, setRole] = useState<'buyer' | 'farmer'>(searchParams.get('role') === 'farmer' ? 'farmer' : 'buyer');
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const change = (part: Partial<typeof EMPTY>) => setForm((current) => ({ ...current, ...part }));

  // Someone sent here from a page they may open goes straight back to it when their session is still valid
  useEffect(() => {
    const from = location.state?.from;
    if (API_DEMO_MODE || !from || typeof from.pathname !== 'string' ||
        !/^\/(buyer|farmer|driver|admin)(\/|$)/.test(from.pathname)) return;
    let active = true;
    void fetchCurrentUser().then(() => {
      if (active && useAuthStore.getState().isAuthenticated) navigate(from, { replace: true });
    });
    return () => { active = false; };
  }, [fetchCurrentUser, location.state, navigate]);

  const openDemo = (demoRole: Role) => {
    queries.clear();
    switchDemoRole(demoRole);
    navigate(dashboardPath(demoRole));
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    const { phone, password, name, business_type, address, village, taluk } = form;
    try {
      const session = mode === 'login'
        ? await requestApi<AuthSession>('/auth/login', 'POST', { phone, password })
        : await requestApi<AuthSession>('/auth/register', 'POST', {
            role, phone, password, name: name.trim(),
            ...(role === 'buyer'
              ? { business_name: name.trim(), business_type, address: address.trim() }
              : { village: village.trim(), taluk: taluk.trim() }),
          });
      queries.clear();
      navigate(dashboardPath(acceptSession(session).role), { replace: true });
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };

  // Works only against a development server until an SMS provider is connected
  const requestCode = async () => {
    setError('');
    try {
      const request = await loginWithPhone(form.phone);
      navigate(`/auth/verify?${new URLSearchParams({ req: request, phone: form.phone })}`);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not request a code.');
    }
  };

  const demoRoles = [
    { id: 'buyer', label: isKn ? 'ಖರೀದಿದಾರ' : 'Buyer', Icon: ShoppingBag },
    { id: 'farmer', label: isKn ? 'ರೈತ' : 'Farmer', Icon: Sprout },
    { id: 'driver', label: isKn ? 'ಚಾಲಕ' : 'Driver', Icon: Truck },
    { id: 'admin', label: isKn ? 'ತಂಡ' : 'Operations', Icon: Shield },
  ] as const;

  return (
    <div className="portal flex min-h-screen flex-col bg-white dark:bg-slate-950 lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <section className="relative flex flex-col bg-primary lg:min-h-screen">
        <TripScene moving km={67} maxLorry={440} lorryShare={0.6} sunAt={0.64} className="h-52 sm:h-[21rem] lg:h-auto lg:flex-1" />
        <header className="absolute inset-x-0 top-0 flex items-center justify-between p-4 sm:p-6">
          <button type="button" onClick={() => navigate('/')} aria-label="KrishiLink home"><Logo size="sm" textColor="text-white" /></button>
          <LanguageSwitch className="!bg-ink/50" />
        </header>
        <div className="hidden border-t-8 border-trim px-8 py-8 text-white lg:block">
          <h2 className="text-4xl">{isKn ? 'ಹೊಲದಿಂದ ಅಡುಗೆಮನೆಗೆ, ಒಂದೇ ರಾತ್ರಿಯಲ್ಲಿ' : 'From the farm to the kitchen overnight'}</h2>
          <p className="mt-2 max-w-md text-lg text-blue-100">
            {isKn ? 'ರಾತ್ರಿ 8ರೊಳಗೆ ಆರ್ಡರ್ ಮಾಡಿ, ಬೆಳಿಗ್ಗೆ 11:30ರೊಳಗೆ ಪಡೆಯಿರಿ.' : 'Farmers list by 6 pm, kitchens order by 8 pm, and the lorry is there by 11:30 am.'}
          </p>
        </div>
      </section>

      <main className="flex flex-1 flex-col lg:justify-center">
        <section className="mx-auto w-full max-w-lg px-4 py-8 sm:px-8">
          {API_DEMO_MODE ? (
            <div className="space-y-5">
              <div>
                <h1 className="text-2xl font-black">{isKn ? 'ಡೆಮೊ ತೆರೆಯಿರಿ' : 'Open the demo'}</h1>
                <p className="text-sm text-slate-500 mt-1">
                  {isKn ? 'ಇಲ್ಲಿರುವ ಎಲ್ಲಾ ಹೆಸರು ಮತ್ತು ಅಂಕಿಗಳು ಮಾದರಿ ಮಾತ್ರ.' : 'All names and numbers in the demo are samples. Nothing is saved.'}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {demoRoles.map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => openDemo(id)}
                    className="p-5 rounded-2xl border-2 border-slate-300 dark:border-slate-700 hover:border-ink hover:bg-sign-400 hover:text-ink flex flex-col items-center gap-2 font-bold"
                  >
                    <Icon className="h-7 w-7 " />
                    {label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              <div className="flex border-b-2 border-ink dark:border-slate-300" role="tablist">
                {(['login', 'register'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={mode === tab}
                    onClick={() => { setMode(tab); setError(''); }}
                    className={`flex-1 min-h-[48px] rounded-t-lg text-lg font-semibold ${mode === tab ? 'bg-ink text-white dark:bg-white dark:text-ink' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}
                  >
                    {tab === 'login' ? (isKn ? 'ಲಾಗಿನ್' : 'Log in') : isKn ? 'ಹೊಸ ಖಾತೆ' : 'Create account'}
                  </button>
                ))}
              </div>

              {mode === 'register' && (
                <>
                  <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label={isKn ? 'ನೀವು ಯಾರು?' : 'I am a'}>
                    {demoRoles.slice(0, 2).map(({ id, label, Icon }) => (
                      <button
                        key={id}
                        type="button"
                        role="radio"
                        aria-checked={role === id}
                        onClick={() => setRole(id as 'buyer' | 'farmer')}
                        className={`p-4 rounded-2xl border font-bold flex items-center justify-center gap-2 ${
                          role === id ? 'border-ink bg-sign-400 text-ink' : 'border-slate-400 dark:border-slate-600'
                        }`}
                      >
                        <Icon className="h-5 w-5" />
                        {label}
                      </button>
                    ))}
                  </div>
                  <TextField
                    label={role === 'buyer' ? (isKn ? 'ವ್ಯವಹಾರದ ಹೆಸರು' : 'Business name') : isKn ? 'ಪೂರ್ಣ ಹೆಸರು' : 'Full name'}
                    required
                    maxLength={120}
                    value={form.name}
                    onChange={(name) => change({ name })}
                  />
                </>
              )}

              <div>
                <p className="mb-1 text-[.9375rem] font-medium">{isKn ? 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ' : 'Mobile number'}</p>
                <PhoneInput value={form.phone} onChange={(phone) => change({ phone })} placeholder="" />
              </div>

              {mode === 'register' && role === 'buyer' && (
                <>
                  <Field label={isKn ? 'ವ್ಯವಹಾರದ ವಿಧ' : 'Business type'}>
                    <select value={form.business_type} onChange={(event) => change({ business_type: event.target.value })} className={inputClass}>
                      {BUYER_TYPES.map((type) => <option key={type} value={type}>{buyerType(type)}</option>)}
                    </select>
                  </Field>
                  <TextField label={isKn ? 'ಡೆಲಿವರಿ ವಿಳಾಸ' : 'Delivery address'} required minLength={5} maxLength={500} value={form.address} onChange={(address) => change({ address })} />
                </>
              )}
              {mode === 'register' && role === 'farmer' && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <TextField label={isKn ? 'ಗ್ರಾಮ' : 'Village'} required maxLength={120} value={form.village} onChange={(village) => change({ village })} />
                  <TextField label={isKn ? 'ತಾಲೂಕು' : 'Taluk'} maxLength={120} value={form.taluk} onChange={(taluk) => change({ taluk })} />
                </div>
              )}

              <Field
                label={isKn ? 'ಪಾಸ್‌ವರ್ಡ್' : 'Password'}
                hint={mode === 'register' ? (isKn ? `ಕನಿಷ್ಠ ${MIN_PASSWORD} ಅಕ್ಷರ` : `At least ${MIN_PASSWORD} characters`) : undefined}
              >
                <PasswordInput value={form.password} onChange={(password) => change({ password })} isNew={mode === 'register'} isKn={isKn} />
              </Field>

              {error && <Notice tone="error">{error}</Notice>}

              <Button type="submit" size="xl" disabled={busy || form.phone.length !== 10} className="w-full font-black">
                {busy ? (isKn ? 'ದಯವಿಟ್ಟು ಕಾಯಿರಿ…' : 'Please wait…') : mode === 'login' ? (isKn ? 'ಲಾಗಿನ್' : 'Log in') : isKn ? 'ಖಾತೆ ತೆರೆಯಿರಿ' : 'Create account'}
              </Button>
              {import.meta.env.DEV && mode === 'login' && (
                <button type="button" disabled={form.phone.length !== 10} onClick={requestCode} className="w-full min-h-[44px] text-sm font-bold text-slate-500 underline underline-offset-4 disabled:opacity-50">
                  Log in with a code (development only)
                </button>
              )}
              <p className="text-sm text-slate-500 text-center">
                {mode === 'login'
                  ? isKn ? 'ಪಾಸ್‌ವರ್ಡ್ ಮರೆತಿದ್ದರೆ ನಮ್ಮ ತಂಡವನ್ನು ಸಂಪರ್ಕಿಸಿ.' : 'Forgot your password? Contact our team.'
                  : isKn ? 'ಚಾಲಕರ ಮತ್ತು ತಂಡದ ಖಾತೆಗಳನ್ನು ನಮ್ಮ ತಂಡ ತೆರೆಯುತ್ತದೆ.' : 'Driver and staff accounts are created by our team.'}
              </p>
            </form>
          )}
        </section>
      </main>
    </div>
  );
};
