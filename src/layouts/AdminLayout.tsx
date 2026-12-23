import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeftRight, Bell, IndianRupee, LayoutDashboard, LineChart, LogOut, Menu, Moon, Navigation, Send,
  Settings, ShoppingCart, Store, Sun, TrendingUp, Truck, Users, Warehouse, X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { LanguageSwitch } from '../components/common/LanguageSwitch';
import { Notice } from '../components/common/Notice';
import { TextField } from '../components/forms/Field';
import { Button } from '../components/ui/button';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../components/ui/dialog';
import { useAlerts } from '../features/pricing/hooks';
import { updateMyName } from '../lib/api';
import { API_DEMO_MODE } from '../lib/api/client';
import { APP_NAME } from '../lib/constants';
import { useAuthStore } from '../stores/authStore';
import { useUiStore } from '../stores/uiStore';
import { useLogout } from './PortalLayout';

export const AdminLayout: React.FC = () => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { t } = useTranslation();
  const logout = useLogout();
  const { darkMode, toggleDarkMode, sidebarOpen, toggleSidebar } = useUiStore();
  const { user, setUser } = useAuthStore();
  const isHubStaff = user?.role === 'hub_staff';
  const { data: alerts = [] } = useAlerts(!isHubStaff);
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState('');

  useEffect(() => setMenuOpen(false), [pathname]);

  const sections = [
    {
      title: 'Operations',
      items: [
        { label: t('admin.controlTower'), path: '/admin', Icon: LayoutDashboard },
        { label: t('admin.orders'), path: '/admin/orders', Icon: ShoppingCart },
        { label: t('admin.dispatch'), path: '/admin/dispatch', Icon: Send },
        { label: t('admin.trips'), path: '/admin/trips', Icon: Truck },
        { label: t('admin.hubs'), path: '/admin/hubs', Icon: Warehouse, hubStaff: true },
        { label: t('admin.transfers'), path: '/admin/transfers', Icon: ArrowLeftRight },
      ],
    },
    {
      title: 'People',
      items: [
        { label: t('admin.farmers'), path: '/admin/farmers', Icon: Users },
        { label: t('admin.buyers'), path: '/admin/buyers', Icon: Store },
        { label: t('admin.drivers'), path: '/admin/drivers', Icon: Navigation },
      ],
    },
    {
      title: 'Prices and money',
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

  const links = (showText: boolean) => sections.map((section) => (
    <div key={section.title}>
      {showText && <p className="px-3 text-xs font-bold text-slate-500 mb-1.5">{section.title}</p>}
      <div className="space-y-1">
        {section.items.map(({ label, path, Icon }) => (
          <NavLink
            key={path}
            to={path}
            end={path === '/admin'}
            title={showText ? undefined : label}
            aria-label={label}
            className={({ isActive }) => `flex items-center gap-3 px-3 min-h-[42px] rounded-xl text-sm font-semibold ${
              isActive ? 'bg-primary text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            {showText && <span className="truncate">{label}</span>}
          </NavLink>
        ))}
      </div>
    </div>
  ));

  const saveName = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    try {
      await updateMyName(name.trim());
      if (user) setUser({ ...user, name: name.trim() });
      setProfileOpen(false);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not save');
    }
  };

  const today = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date());
  const initials = (user?.name ?? 'A').split(' ').filter(Boolean).slice(0, 2).map((word) => word[0].toUpperCase()).join('');
  const iconButton = 'relative h-10 w-10 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 flex">
      <aside className={`hidden lg:flex flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 z-30 sticky top-0 h-screen shrink-0 ${sidebarOpen ? 'w-60' : 'w-[72px]'}`}>
        <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2.5 h-[65px]">
          <img src="/logo.png" alt={APP_NAME} className="h-9 w-auto object-contain shrink-0" />
          {sidebarOpen && <span className="font-black">{APP_NAME}</span>}
        </div>
        <nav className="flex-1 overflow-y-auto p-3 space-y-5">{links(sidebarOpen)}</nav>
        <button type="button" onClick={toggleSidebar} aria-label={sidebarOpen ? 'Make menu smaller' : 'Make menu wider'} className="m-3 h-10 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center">
          <Menu className="h-4 w-4" />
        </button>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 h-[65px] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button type="button" onClick={() => setMenuOpen(!menuOpen)} aria-label="Menu" aria-expanded={menuOpen} className={`${iconButton} lg:hidden`}>
              {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <span className="hidden sm:block text-sm font-bold truncate">{today}</span>
            {API_DEMO_MODE && <span className="text-xs font-bold px-2 py-1 rounded-lg bg-amber-100 text-amber-900">Demo data</span>}
          </div>
          <div className="flex items-center gap-2">
            <LanguageSwitch />
            {!isHubStaff && (
              <button type="button" onClick={() => navigate('/admin')} aria-label={`${alerts.length} alerts`} className={iconButton}>
                <Bell className="h-4 w-4" />
                {alerts.length > 0 && (
                  <span className="absolute -top-1 -right-1 h-5 min-w-[20px] px-1 rounded-full bg-red-600 text-xs font-bold text-white flex items-center justify-center">{alerts.length}</span>
                )}
              </button>
            )}
            <button type="button" onClick={toggleDarkMode} aria-label={darkMode ? 'Use light colours' : 'Use dark colours'} className={`${iconButton} hidden sm:flex`}>
              {darkMode ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => { setName(user?.name ?? ''); setError(''); setProfileOpen(true); }}
              aria-label="Your account"
              className="flex items-center gap-2 h-10 pl-1.5 pr-1.5 xl:pr-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <span className="h-7 w-7 rounded-lg bg-emerald-600 text-white font-bold text-xs flex items-center justify-center">{initials}</span>
              <span className="hidden xl:block text-sm font-bold max-w-[160px] truncate">{user?.name}</span>
            </button>
          </div>
        </header>

        {menuOpen && (
          <nav className="lg:hidden bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 p-4 grid gap-5 sm:grid-cols-3">{links(true)}</nav>
        )}

        <main className="flex-1 p-4 sm:p-6 min-w-0"><Outlet /></main>
      </div>

      <Dialog open={profileOpen} onOpenChange={setProfileOpen}>
        <form onSubmit={saveName}>
          <DialogHeader>
            <DialogTitle>Your account</DialogTitle>
            <DialogDescription>{user?.phone} · {isHubStaff ? 'Hub staff' : 'Operations team'}</DialogDescription>
          </DialogHeader>
          <TextField label="Name" required maxLength={120} value={name} onChange={setName} />
          {error && <Notice tone="error" className="mt-3">{error}</Notice>}
          <DialogFooter className="mt-5">
            <Button type="button" variant="outline" onClick={logout} className="text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700 sm:mr-auto">
              <LogOut className="h-4 w-4 mr-1.5" />
              Log out
            </Button>
            <Button type="submit" disabled={!name.trim()}>Save</Button>
          </DialogFooter>
        </form>
      </Dialog>
    </div>
  );
};
