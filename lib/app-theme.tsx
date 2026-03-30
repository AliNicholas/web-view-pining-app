import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';

export type AppThemeMode = 'light' | 'dark';

export type AppThemeColors = {
  mode: AppThemeMode;
  background: string;
  backgroundMuted: string;
  surface: string;
  surfaceAlt: string;
  surfaceStrong: string;
  text: string;
  textMuted: string;
  textSoft: string;
  accent: string;
  accentStrong: string;
  accentContrast: string;
  accentSoft: string;
  border: string;
  borderSoft: string;
  shadow: string;
  destructive: string;
  destructiveSoft: string;
  overlay: string;
  scannerBackground: string;
  scannerOverlay: string;
  scannerBorder: string;
};

type AppThemeContextValue = {
  colors: AppThemeColors;
  mode: AppThemeMode;
  setMode: (mode: AppThemeMode) => void;
  toggleMode: () => void;
};

const STORAGE_KEY = '@asm-digital-app/theme-mode';

const LIGHT_THEME: AppThemeColors = {
  mode: 'light',
  background: '#f8fafc',
  backgroundMuted: '#eef4ff',
  surface: '#ffffff',
  surfaceAlt: '#f8fbff',
  surfaceStrong: '#dbeafe',
  text: '#0f172a',
  textMuted: '#64748b',
  textSoft: '#94a3b8',
  accent: '#2563eb',
  accentStrong: '#1d4ed8',
  accentContrast: '#ffffff',
  accentSoft: '#dbeafe',
  border: '#cbd5e1',
  borderSoft: '#e2e8f0',
  shadow: '#0f172a',
  destructive: '#dc2626',
  destructiveSoft: '#fee2e2',
  overlay: 'rgba(15, 23, 42, 0.45)',
  scannerBackground: '#020617',
  scannerOverlay: 'rgba(2, 6, 23, 0.22)',
  scannerBorder: '#bfdbfe',
};

const DARK_THEME: AppThemeColors = {
  mode: 'dark',
  background: '#020617',
  backgroundMuted: '#0f172a',
  surface: '#0f172a',
  surfaceAlt: '#111c34',
  surfaceStrong: '#172554',
  text: '#e2e8f0',
  textMuted: '#94a3b8',
  textSoft: '#64748b',
  accent: '#60a5fa',
  accentStrong: '#3b82f6',
  accentContrast: '#eff6ff',
  accentSoft: '#172554',
  border: '#334155',
  borderSoft: '#1e293b',
  shadow: '#020617',
  destructive: '#f87171',
  destructiveSoft: 'rgba(248, 113, 113, 0.16)',
  overlay: 'rgba(2, 6, 23, 0.72)',
  scannerBackground: '#020617',
  scannerOverlay: 'rgba(2, 6, 23, 0.3)',
  scannerBorder: '#60a5fa',
};

const AppThemeContext = createContext<AppThemeContextValue | null>(null);

export function AppThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<AppThemeMode>('light');

  useEffect(() => {
    let isMounted = true;

    async function loadStoredTheme() {
      try {
        const storedValue = await AsyncStorage.getItem(STORAGE_KEY);

        if (!isMounted || (storedValue !== 'light' && storedValue !== 'dark')) {
          return;
        }

        setModeState(storedValue);
      } catch {
        // Keep the default theme if storage cannot be read.
      }
    }

    void loadStoredTheme();

    return () => {
      isMounted = false;
    };
  }, []);

  const setMode = (nextMode: AppThemeMode) => {
    setModeState(nextMode);
    void AsyncStorage.setItem(STORAGE_KEY, nextMode).catch(() => undefined);
  };

  const toggleMode = () => {
    setModeState((currentMode) => {
      const nextMode = currentMode === 'light' ? 'dark' : 'light';
      void AsyncStorage.setItem(STORAGE_KEY, nextMode).catch(() => undefined);
      return nextMode;
    });
  };

  const colors = mode === 'dark' ? DARK_THEME : LIGHT_THEME;

  return (
    <AppThemeContext.Provider
      value={{
        colors,
        mode,
        setMode,
        toggleMode,
      }}>
      {children}
    </AppThemeContext.Provider>
  );
}

export function useAppTheme() {
  const context = useContext(AppThemeContext);

  if (!context) {
    throw new Error('useAppTheme must be used inside AppThemeProvider.');
  }

  return context;
}

