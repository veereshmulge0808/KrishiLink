import { create } from 'zustand';

const THEME_KEY = 'krishilink_theme';

interface UiState {
  darkMode: boolean;
  sidebarOpen: boolean;
  toggleDarkMode: () => void;
  toggleSidebar: () => void;
}

function applyTheme(dark: boolean) {
  document.documentElement.classList.toggle('dark', dark);
  return dark;
}

export const useUiStore = create<UiState>((set, get) => ({
  darkMode: applyTheme(localStorage.getItem(THEME_KEY) === 'dark'),
  sidebarOpen: true,
  toggleDarkMode: () => {
    const darkMode = applyTheme(!get().darkMode);
    localStorage.setItem(THEME_KEY, darkMode ? 'dark' : 'light');
    set({ darkMode });
  },
  toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),
}));
