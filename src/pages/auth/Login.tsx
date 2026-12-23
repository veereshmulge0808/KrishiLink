import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff, Scale, ShoppingBag, Sprout, Truck, Shield, IndianRupee } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { LanguageSwitch } from '../../components/common/LanguageSwitch';
import { Logo } from '../../components/common/Logo';
import { Notice } from '../../components/common/Notice';
import { Field, inputClass, TextField } from '../../components/forms/Field';
import { PhoneInput } from '../../components/forms/PhoneInput';
import { Button } from '../../components/ui/button';
import { API_DEMO_MODE, requestApi } from '../../lib/api/client';
import { BUYER_TYPES } from '../../lib/constants';
import { useAuthStore, type AuthSession } from '../../stores/authStore';
import { Role } from '../../types';

const dashboardPath = (role: Role) => (role === 'hub_staff' ? '/admin/hubs' : `/${role}`);
const MIN_PASSWORD = 8;
const EMPTY = { name: '', phone: '', password: '', business_type: BUYER_TYPES[0], address: '', village: '', taluk: '' };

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

  const points = [
    { Icon: Scale, title: 'Weighed in front of the farmer', text: 'Every kilogram is recorded at pickup and again at the hub.' },
    { Icon: Truck, title: 'One planned vehicle, many farms', text: 'Small harvests share a route, so a small farm can still sell.' },
    { Icon: IndianRupee, title: 'Clear statements', text: 'Farmers see the price, commission and transport share for each day.' },
  ];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col p-4 sm:p-6 lg:p-8">
      <header className="max-w-6xl w-full mx-auto flex items-center justify-between pb-4">
        <button type="button" onClick={() => navigate('/')} aria-label="KrishiLink home"><Logo size="sm" /></button>
        <LanguageSwitch />
      </header>

      <main className="max-w-6xl w-full mx-auto my-auto bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden grid lg:grid-cols-12">
        <section className="hidden lg:flex lg:col-span-5 bg-emerald-900 text-white p-10 flex-col justify-center gap-8">
          <h2 className="text-3xl font-black leading-tight">From the farm to the kitchen, with every step recorded.</h2>
          <ul className="space-y-5">
            {points.map(({ Icon, title, text }) => (
              <li key={title} className="flex gap-3">
                <Icon className="h-6 w-6 text-emerald-300 shrink-0" />
                <div><p className="font-bold">{title}</p><p className="text-sm text-emerald-100/80">{text}</p></div>
              </li>
            ))}
          </ul>
        </section>

        <section className="lg:col-span-7 p-6 sm:p-10">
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
                    className="p-5 rounded-2xl border border-slate-200 dark:border-slate-700 hover:border-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 flex flex-col items-center gap-2 font-bold"
                  >
                    <Icon className="h-7 w-7 text-emerald-700 dark:text-emerald-400" />
                    {label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-4 max-w-lg mx-auto">
              <div className="flex p-1 bg-slate-100 dark:bg-slate-800 rounded-2xl" role="tablist">
                {(['login', 'register'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={mode === tab}
                    onClick={() => { setMode(tab); setError(''); }}
                    className={`flex-1 min-h-[44px] rounded-xl font-bold text-sm ${mode === tab ? 'bg-white dark:bg-slate-900 shadow-sm' : 'text-slate-500'}`}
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
                          role === id ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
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
                <p className="text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">{isKn ? 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ' : 'Mobile number'}</p>
                <PhoneInput value={form.phone} onChange={(phone) => change({ phone })} placeholder="" />
              </div>

              {mode === 'register' && role === 'buyer' && (
                <>
                  <Field label={isKn ? 'ವ್ಯವಹಾರದ ವಿಧ' : 'Business type'}>
                    <select value={form.business_type} onChange={(event) => change({ business_type: event.target.value })} className={inputClass}>
                      {BUYER_TYPES.map((type) => <option key={type}>{type}</option>)}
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
