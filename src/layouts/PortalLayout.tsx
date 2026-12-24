import React from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Logo } from '../components/common/Logo';
import { LanguageSwitch } from '../components/common/LanguageSwitch';
import { useAuthStore } from '../stores/authStore';
import { useCartStore } from '../stores/cartStore';

export interface PortalTab {
  label: string;
  hint?: string;
  path: string;
  icon: React.ReactNode;
  /** Extra path prefixes that belong to this tab */
  alsoActiveFor?: string[];
}

interface PortalLayoutProps {
  subtitle: string;
  homePath: string;
  tabs: PortalTab[];
  accent: 'emerald' | 'blue';
  headerExtras?: React.ReactNode;
  banner?: React.ReactNode;
}

const ACCENTS = {
  emerald: { solid: 'bg-emerald-600 text-white shadow-md', soft: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' },
  blue: { solid: 'bg-blue-600 text-white shadow-md', soft: 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300' },
};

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
export const PortalLayout: React.FC<PortalLayoutProps> = ({ subtitle, homePath, tabs, accent, headerExtras, banner }) => {
  const { pathname } = useLocation();
  const { i18n } = useTranslation();
  const logout = useLogout();
  const isKn = i18n.language === 'kn';
  const colors = ACCENTS[accent];
  const isActive = (tab: PortalTab) =>
    pathname === tab.path || !!tab.alsoActiveFor?.some((prefix) => pathname.startsWith(prefix));

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white flex flex-col font-sans">
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-2.5">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
          <Link to={homePath} className="min-w-0">
            <Logo size="sm" showSubtitle={true} subtitle={subtitle} />
          </Link>

          <nav className="hidden md:flex items-center gap-1.5" aria-label={subtitle}>
            {tabs.map((tab) => (
              <Link
                key={tab.path}
                to={tab.path}
                aria-current={isActive(tab) ? 'page' : undefined}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-bold transition-colors ${
                  isActive(tab)
                    ? colors.soft
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-1.5 shrink-0">
            <LanguageSwitch />
            {headerExtras}
            <button
              type="button"
              onClick={logout}
              className="flex items-center gap-1.5 p-2 lg:px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 text-xs font-bold"
              aria-label={isKn ? 'ಲಾಗ್ ಔಟ್' : 'Log out'}
              title={isKn ? 'ಲಾಗ್ ಔಟ್' : 'Log out'}
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden lg:inline">{isKn ? 'ಲಾಗ್ ಔಟ್' : 'Log out'}</span>
            </button>
          </div>
        </div>
      </header>

      {banner}

      <main className="flex-1 w-full max-w-7xl mx-auto p-4 sm:p-6 pb-28 md:pb-10">
        <Outlet />
      </main>

      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 p-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] flex gap-1.5 shadow-2xl"
        aria-label={subtitle}
      >
        {tabs.map((tab) => (
          <Link
            key={tab.path}
            to={tab.path}
            aria-current={isActive(tab) ? 'page' : undefined}
            className={`flex-1 min-w-0 flex flex-col items-center justify-center py-2 px-1 rounded-2xl min-h-[54px] transition-colors ${
              isActive(tab) ? colors.solid : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {tab.icon}
            <span className="text-xs font-black leading-tight mt-0.5">{tab.label}</span>
            {tab.hint && <span className="text-[10px] leading-tight opacity-80">{tab.hint}</span>}
          </Link>
        ))}
      </nav>
    </div>
  );
};
