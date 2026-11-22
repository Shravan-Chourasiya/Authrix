import { createContext } from 'react';

export type Theme = 'dark' | 'light';

export const THEME_STORAGE_KEY = 'authrix-theme';

export interface ThemeContextValue {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
}

export const ThemeContext = createContext<ThemeContextValue | null>(null);

/**
 * Reads the value the blocking script in index.html already applied, so React
 * adopts the current theme instead of overriding it on mount.
 */
export const readAppliedTheme = (): Theme =>
  typeof document !== 'undefined' &&
  document.documentElement.dataset.theme === 'light'
    ? 'light'
    : 'dark';
