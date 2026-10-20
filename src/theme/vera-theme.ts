import type { PropsWithChildren } from 'react';
import { createContext, createElement, useCallback, useContext, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';

export const palette = {
  primary: '#33BBFF',
  primaryStrong: '#079FEA',
  white: '#FFFFFF',
  black: '#111111',
  success: '#16A36A',
  warning: '#D88716',
  danger: '#D84B4B',
};

const light = {
  background: '#F5F5F5',
  card: '#FFFFFF',
  elevated: '#FFFFFF',
  text: '#0A0A0A',
  muted: '#737373',
  faint: '#A3A3A3',
  border: '#E5E5E5',
  input: '#E5E5E5',
  nav: '#000000',
  navText: '#FFFFFF',
  softPrimary: '#E7F7FF',
  softSuccess: '#E8F7F0',
  softWarning: '#FFF4E3',
  softDanger: '#FDECEC',
};

const dark = {
  background: '#060606',
  card: '#121212',
  elevated: '#1D1D1D',
  text: '#FAFAFA',
  muted: '#A1A1A1',
  faint: '#737373',
  border: 'rgba(255,255,255,0.12)',
  input: 'rgba(255,255,255,0.16)',
  nav: '#121212',
  navText: '#FFFFFF',
  softPrimary: '#123B4E',
  softSuccess: '#173B2D',
  softWarning: '#48351C',
  softDanger: '#482424',
};

export type VeraColors = typeof light;

type ThemeContextValue = {
  dark: boolean;
  colors: VeraColors;
  toggleTheme: () => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function VeraThemeProvider({ children }: PropsWithChildren) {
  const systemScheme = useColorScheme();
  const [override, setOverride] = useState<'light' | 'dark' | null>(null);
  const darkMode = (override ?? systemScheme) === 'dark';
  const toggleTheme = useCallback(() => {
    setOverride(darkMode ? 'light' : 'dark');
  }, [darkMode]);
  const value = useMemo(
    () => ({
      dark: darkMode,
      colors: darkMode ? dark : light,
      toggleTheme,
    }),
    [darkMode, toggleTheme],
  );
  return createElement(ThemeContext.Provider, { value }, children);
}

export function useVeraTheme() {
  const context = useContext(ThemeContext);
  const scheme = useColorScheme();
  if (context) return context;
  return {
    dark: scheme === 'dark',
    colors: scheme === 'dark' ? dark : light,
    toggleTheme: () => undefined,
  };
}

export const layout = {
  screenPadding: 24,
  cardRadius: 14,
  controlRadius: 10,
  maxWidth: 1100,
};
