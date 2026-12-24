import { create } from 'zustand';
import { DEFAULT_PAINT, PAINTS } from '../theme/paints';

const THEME_KEY = 'krishilink_theme';
const PAINT_KEY = 'krishilink_paint';

interface UiState {
  darkMode: boolean;
  sidebarOpen: boolean;
  paint: string;
  setPaint: (id: string) => void;
  toggleDarkMode: () => void;
  toggleSidebar: () => void;
}

function applyTheme(dark: boolean) {
  document.documentElement.classList.toggle('dark', dark);
  return dark;
}

/** Repaints the lorry and the app */
function applyPaint(id: string | null) {
  const paint = PAINTS.find((one) => one.id === id) ?? PAINTS.find((one) => one.id === DEFAULT_PAINT)!;
  document.documentElement.dataset.paint = paint.id;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', paint.body);
  return paint.id;
}

export const useUiStore = create<UiState>((set, get) => ({
  darkMode: applyTheme(localStorage.getItem(THEME_KEY) === 'dark'),
  sidebarOpen: true,
  paint: applyPaint(localStorage.getItem(PAINT_KEY)),
  setPaint: (id) => {
    const paint = applyPaint(id);
    localStorage.setItem(PAINT_KEY, paint);
    set({ paint });
  },
  toggleDarkMode: () => {
    const darkMode = applyTheme(!get().darkMode);
    localStorage.setItem(THEME_KEY, darkMode ? 'dark' : 'light');
    set({ darkMode });
  },
  toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),
}));
