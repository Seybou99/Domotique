import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { darkTheme, lightTheme, type Theme } from './theme';

/** Choix de l'utilisateur ; `system` suit le réglage du téléphone. */
export type Appearance = 'system' | 'light' | 'dark';

type Ctx = {
  theme: Theme;
  /** Apparence effectivement affichée. */
  mode: 'dark' | 'light';
  /** Choix mémorisé. */
  appearance: Appearance;
  setAppearance: (a: Appearance) => void;
  /** Force un mode précis — équivaut à `setAppearance`. */
  setMode: (m: 'dark' | 'light') => void;
};

const STORAGE_KEY = 'appearance';

const ThemeContext = createContext<Ctx>({
  theme: darkTheme,
  mode: 'dark',
  appearance: 'system',
  setAppearance: () => {},
  setMode: () => {},
});

export function ThemeProvider({
  children,
  initialAppearance = 'system',
}: {
  children: React.ReactNode;
  initialAppearance?: Appearance;
}) {
  const system = useColorScheme();
  const [appearance, setAppearanceState] = useState<Appearance>(initialAppearance);

  // Le choix est lu après coup : le premier rendu suit le système, sans attendre
  // le trousseau, puis bascule si l'utilisateur avait choisi autre chose.
  useEffect(() => {
    SecureStore.getItemAsync(STORAGE_KEY)
      .then((saved) => {
        if (saved === 'light' || saved === 'dark' || saved === 'system') setAppearanceState(saved);
      })
      .catch(() => {});
  }, []);

  const value = useMemo<Ctx>(() => {
    const mode = appearance === 'system' ? (system === 'light' ? 'light' : 'dark') : appearance;
    const setAppearance = (next: Appearance) => {
      setAppearanceState(next);
      void SecureStore.setItemAsync(STORAGE_KEY, next).catch(() => {});
    };
    return {
      mode,
      appearance,
      theme: mode === 'dark' ? darkTheme : lightTheme,
      setAppearance,
      setMode: setAppearance,
    };
  }, [appearance, system]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext).theme;
}

export function useThemeMode() {
  const { mode, setMode, appearance, setAppearance } = useContext(ThemeContext);
  return { mode, setMode, appearance, setAppearance };
}
