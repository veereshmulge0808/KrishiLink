import React, { useEffect, useState } from 'react';
import { Outlet, ScrollRestoration, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeftRight, Bell, IndianRupee, KeyRound, LayoutDashboard, LineChart, LogOut, Menu, Moon, Navigation, PanelLeftClose, PanelLeftOpen, Send,
  Settings, ShoppingCart, Store, Sun, TrendingUp, Truck, Users, Warehouse,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSay } from '../i18n/say';
import { LanguageSwitch } from '../components/common/LanguageSwitch';
import { Notice } from '../components/common/Notice';
import { TextField } from '../components/forms/Field';
import { Button } from '../components/ui/button';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../components/ui/dialog';
import { Sheet } from '../components/ui/sheet';
import { ChangePassword } from '../components/admin/ChangePassword';
import { RoadMenu } from '../components/admin/RoadMenu';
import { useAlerts } from '../features/pricing/hooks';
import { updateMyName } from '../lib/api';
import { APP_NAME, APP_NAME_KN } from '../lib/constants';
import { API_DEMO_MODE } from '../lib/api/client';
import { useStaffSession } from '../lib/staffSession';
import { useAuthStore } from '../stores/authStore';
import { useUiStore } from '../stores/uiStore';
import { useLogout } from './PortalLayout';

export const AdminLayout: React.FC = () => {
  const say = useSay();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { t, i18n } = useTranslation();
  const logout = useLogout();
  useStaffSession((why) => { logout(); useAuthStore.setState({ ended: why }); });
  const { darkMode, toggleDarkMode, sidebarOpen, toggleSidebar } = useUiStore();
  const { user, setUser } = useAuthStore();
  const isHubStaff = user?.role === 'hub_staff';
  const { data: alerts = [] } = useAlerts(!isHubStaff);
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwordSaved, setPasswordSaved] = useState(false);
  const [newName, setNewName] = useState('');
  const [error, setError] = useState('');

  useEffect(() => setMenuOpen(false), [pathname]);

  const sections = [
    {
      title: say('Operations'),
      items: [
        { label: t('admin.controlTower'), path: '/admin', Icon: LayoutDashboard },
        { label: t('admin.orders'), path: '/admin/orders', Icon: ShoppingCart },
        { label: t('admin.dispatch'), path: '/admin/dispatch', Icon: Send },
        { label: t('admin.trips'), path: '/admin/trips', Icon: Truck },
        { label: t('admin.hubs'), path: '/admin/hubs', Icon: Warehouse, hubStaff: true },
        { label: t('admin.transfers'), path: '/admin/transfers', Icon: ArrowLeftRight, hubStaff: true },
      ],
    },
    {
      title: say('People'),
      items: [
        { label: t('admin.farmers'), path: '/admin/farmers', Icon: Users },
        { label: t('admin.buyers'), path: '/admin/buyers', Icon: Store },
        { label: t('admin.drivers'), path: '/admin/drivers', Icon: Navigation },
      ],
    },
    {
      title: say('Prices and money'),
      items: [
        { label: t('admin.pricing'), path: '/admin/pricing', Icon: TrendingUp },
        { label: t('admin.forecasts'), path: '/admin/forecasts', Icon: LineChart },
        { label: t('admin.payments'), path: '/admin/payments', Icon: IndianRupee },
        { label: t('admin.settings'), path: '/admin/settings', Icon: Settings },
      ],
    },
  ]
    .map((section) => ({ ...section, items: section.items.filter((item) => !isHubStaff || 'hubStaff' in item) }))
    .filter((section) => section.items.length > 0);

  const saveName = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    try {
      await updateMyName(newName.trim());
      if (user) setUser({ ...user, name: newName.trim() });
      setProfileOpen(false);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : say('Could not save'));
    }
  };

  // The lorry of the logo is the one on the road
  const name = (shown: boolean, size = 'text-3xl') => <p className={`relative h-[72px] pl-[84px] pt-5 leading-none ${size}`}>{shown && <span className="lettered [text-shadow:0_2px_6px_#000]">{i18n.language === 'kn' ? APP_NAME_KN : APP_NAME}</span>}</p>;

  const today = new Intl.DateTimeFormat(i18n.language === 'kn' ? 'kn-IN' : 'en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date());
  const initials = (user?.name ?? 'A').split(' ').filter(Boolean).slice(0, 2).map((word) => word[0].toUpperCase()).join('');
  const iconButton = 'relative h-11 w-11 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center';

  return (
    <div className="min-h-screen bg-page text-slate-900 dark:bg-slate-950 dark:text-slate-100 flex">
      <ScrollRestoration />
      <aside style={{ viewTransitionName: 'admin-menu' } as React.CSSProperties} className={`hidden lg:block bg-[#0b0f1c] text-white z-30 sticky top-0 h-screen shrink-0 overflow-y-auto overflow-x-hidden [scrollbar-width:none] ${sidebarOpen ? 'w-60' : 'w-28'}`}>
        <RoadMenu
          sections={sections}
          wide={sidebarOpen}
          head={name(sidebarOpen)}
          foot={(
            <button type="button" onClick={toggleSidebar} aria-label={sidebarOpen ? say('Make menu smaller') : say('Make menu wider')} className="relative mb-3 ml-auto mr-1.5 flex h-11 w-11 items-center justify-center rounded-lg text-white/85 hover:bg-white/10 hover:text-white">
              {sidebarOpen ? <PanelLeftClose className="h-5 w-5" /> : <PanelLeftOpen className="h-5 w-5" />}
            </button>
          )}
        />
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 h-[65px] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button type="button" onClick={() => setMenuOpen(true)} aria-label={say('Menu')} aria-expanded={menuOpen} className={`${iconButton} lg:hidden`}>
              <Menu className="h-5 w-5" />
            </button>
            <span className="hidden sm:block text-sm font-bold truncate">{today}</span>
            {API_DEMO_MODE && <span className="text-xs font-bold px-2 py-1 rounded bg-sign-400 text-ink">{say('Demo data')}</span>}
          </div>
          <div className="flex items-center gap-2">
            <LanguageSwitch className="!border-slate-300 !bg-transparent !text-ink hover:!bg-slate-100 dark:!border-slate-700 dark:!text-white dark:hover:!bg-slate-800" />
            {!isHubStaff && (
              <button type="button" onClick={() => navigate('/admin#alerts')} aria-label={say('{n} alerts', { n: alerts.length })} className={iconButton}>
                <Bell className="h-4 w-4" />
                {alerts.length > 0 && (
                  <span className="absolute -top-1 -right-1 h-5 min-w-[20px] px-1 rounded-full bg-red-600 text-xs font-bold text-white flex items-center justify-center">{alerts.length}</span>
                )}
              </button>
            )}
            <button type="button" onClick={toggleDarkMode} aria-label={darkMode ? say('Use light colours') : say('Use dark colours')} className={`${iconButton} hidden sm:flex`}>
              {darkMode ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => { setNewName(user?.name ?? ''); setError(''); setPasswordSaved(false); setProfileOpen(true); }}
              aria-label={say('Your account')}
              className="flex items-center gap-2 h-11 pl-1.5 pr-1.5 xl:pr-3 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <span className="h-8 w-8 rounded bg-sign-400 text-ink font-bold text-xs flex items-center justify-center">{initials}</span>
              <span className="hidden xl:block text-sm font-bold max-w-[160px] truncate">{user?.name}</span>
            </button>
          </div>
        </header>

        <main style={{ viewTransitionName: 'page' } as React.CSSProperties} className="flex-1 p-4 sm:p-6 min-w-0"><Outlet /></main>
      </div>

      <Sheet side="left" open={menuOpen} onOpenChange={setMenuOpen}>
        <RoadMenu sections={sections} wide head={name(true, 'text-[1.55rem]')} />
      </Sheet>

      <Dialog open={profileOpen} onOpenChange={setProfileOpen}>
        <form onSubmit={saveName}>
          <DialogHeader>
            <DialogTitle>{say('Your account')}</DialogTitle>
            <DialogDescription>{user?.phone} · {isHubStaff ? say('Hub staff') : say('Operations team')}</DialogDescription>
          </DialogHeader>
          <TextField label={say('Name')} required maxLength={120} value={newName} onChange={setNewName} />
          {!API_DEMO_MODE && (
            <Button type="button" variant="outline" className="mt-4" onClick={() => { setProfileOpen(false); setPasswordOpen(true); }}>
              <KeyRound className="mr-1.5 h-4 w-4" />
              {say('Change password')}
            </Button>
          )}
          {passwordSaved && <Notice tone="success" className="mt-3">{say('Your password is changed. Every other device is logged out.')}</Notice>}
          {error && <Notice tone="error" className="mt-3">{error}</Notice>}
          <DialogFooter className="mt-5">
            <Button type="button" variant="outline" onClick={logout} className="text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700 sm:mr-auto">
              <LogOut className="h-4 w-4 mr-1.5" />
              {say('Log out')}
            </Button>
            <Button type="submit" disabled={!newName.trim()}>{say('Save')}</Button>
          </DialogFooter>
        </form>
      </Dialog>
      {passwordOpen && (
        <ChangePassword
          onClose={() => setPasswordOpen(false)}
          onSaved={() => { setPasswordOpen(false); setPasswordSaved(true); setProfileOpen(true); }}
        />
      )}
    </div>
  );
};
