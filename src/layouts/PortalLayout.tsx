import React from 'react';
import { Link, Outlet, ScrollRestoration, useLocation, useNavigate } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Logo } from '../components/common/Logo';
import { LanguageSwitch } from '../components/common/LanguageSwitch';
import { useAuthStore } from '../stores/authStore';
import { useCartStore } from '../stores/cartStore';

export interface PortalTab {
  /** Until every screen has moved to the new look */
  hint?: string;
  label: string;
  path: string;
  icon: React.ReactNode;
  /** Number shown on the tab */
  badge?: number;
  /** Crops fly to this tab when they are added */
  basket?: boolean;
  /** Extra path prefixes that belong to this tab */
  alsoActiveFor?: string[];
}

interface PortalLayoutProps {
  /** Until every screen has moved to the new look */
  accent?: string;
  subtitle: string;
  homePath: string;
  tabs: PortalTab[];
  headerExtras?: React.ReactNode;
  banner?: React.ReactNode;
}

/** Square button in the blue header */
export const HEADER_BUTTON = 'flex h-11 w-11 items-center justify-center rounded-lg text-white hover:bg-white/15';
/** The yellow plate slides from tab to tab */
const ACTIVE = { viewTransitionName: 'tab' } as React.CSSProperties;
const still = (name: string) => ({ viewTransitionName: name }) as React.CSSProperties;
const badge = 'flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1 text-xs font-bold text-white';

/** Ends the session and clears the previous person's data from memory. */
export function useLogout() {
  const logout = useAuthStore((state) => state.logout);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  return () => {
    logout();
    useCartStore.getState().clearCart();
    queryClient.clear();
    navigate('/auth/login', { replace: true });
  };
}

/**
 * Shared frame for the farmer and driver portals.
 * Phones get a bottom tab bar. From the `md` width up the tabs move into the header and content uses the full width.
 */
export const PortalLayout: React.FC<PortalLayoutProps> = ({ subtitle, homePath, tabs, headerExtras, banner }) => {
  const { pathname } = useLocation();
  const { i18n } = useTranslation();
  const logout = useLogout();
  const isKn = i18n.language === 'kn';
  const isActive = (tab: PortalTab) =>
    pathname === tab.path || !!tab.alsoActiveFor?.some((prefix) => pathname.startsWith(prefix));

  return (
    <div className="portal min-h-screen bg-page dark:bg-slate-950 text-slate-900 dark:text-white flex flex-col font-sans">
      <ScrollRestoration />
      <header style={still('header')} className="teeth sticky top-0 z-30 bg-primary px-4 text-white sm:px-6">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3">
          <Link to={homePath} viewTransition className="min-w-0">
            <Logo size="sm" subtitle={subtitle} textColor="text-white" />
          </Link>

          <nav className="hidden h-full md:flex items-stretch gap-1" aria-label={subtitle}>
            {tabs.map((tab) => (
              <Link
                key={tab.path}
                to={tab.path}
                viewTransition
                style={isActive(tab) ? ACTIVE : undefined}
                aria-current={isActive(tab) ? 'page' : undefined}
                className={`relative flex items-center gap-2 px-4 font-semibold ${isActive(tab) ? 'bg-sign-400 text-ink' : 'hover:bg-white/10'}`}
              >
                <span {...(tab.basket ? { 'data-basket': '' } : {})}>{tab.icon}</span>
                <span>{tab.label}</span>
                {!!tab.badge && <span className={badge}>{tab.badge}</span>}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-1.5 shrink-0">
            <LanguageSwitch />
            {headerExtras}
            <button type="button" onClick={logout} className={HEADER_BUTTON} aria-label={isKn ? 'ಲಾಗ್ ಔಟ್' : 'Log out'} title={isKn ? 'ಲಾಗ್ ಔಟ್' : 'Log out'}>
              <LogOut className="h-5 w-5" />
            </button>
          </div>
        </div>
      </header>

      <div className="[&>*:first-child]:pt-4">{banner}</div>

      <main style={still('page')} className="flex-1 w-full max-w-7xl mx-auto p-4 pt-6 sm:p-6 sm:pt-8 pb-28 md:pb-12">
        <Outlet />
      </main>

      <nav
        style={still('tabs')}
        className="md:hidden fixed bottom-0 inset-x-0 z-40 flex border-t-2 border-ink bg-white pb-[env(safe-area-inset-bottom)] dark:bg-slate-900"
        aria-label={subtitle}
      >
        {tabs.map((tab) => (
          <Link
            key={tab.path}
            to={tab.path}
            viewTransition
            style={isActive(tab) ? ACTIVE : undefined}
            aria-current={isActive(tab) ? 'page' : undefined}
            className={`relative flex min-h-[62px] min-w-0 flex-1 flex-col items-center justify-center px-1 ${
              isActive(tab) ? 'bg-sign-400 text-ink' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <span {...(tab.basket ? { 'data-basket': '' } : {})}>{tab.icon}</span>
            <span className="mt-0.5 text-[.9375rem] font-semibold leading-tight">{tab.label}</span>
            {!!tab.badge && <span className={`${badge} absolute right-[calc(50%-1.6rem)] top-1.5`}>{tab.badge}</span>}
          </Link>
        ))}
      </nav>
    </div>
  );
};
