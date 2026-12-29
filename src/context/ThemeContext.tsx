import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';

import { DARK_THEME, LIGHT_THEME, ThemeMode, ThemePalette } from '@/src/constants/theme';
import { getSetting, setSetting } from '@/src/db/database';

interface ThemeContextValue {
  mode: ThemeMode;
  colors: ThemePalette;
  setMode: (mode: ThemeMode) => void;
  cycleMode: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: 'system',
  colors: DARK_THEME,
  setMode: () => {},
  cycleMode: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>('system');

  useEffect(() => {
    getSetting('theme_mode')
      .then((saved) => {
        if (saved === 'light' || saved === 'dark' || saved === 'system') {
          setModeState(saved);
        }
      })
      .catch(() => {});
  }, []);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    setSetting('theme_mode', next).catch(() => {});
  }, []);

  const cycleMode = useCallback(() => {
    setModeState((prev) => {
      const next: ThemeMode = prev === 'system' ? 'light' : prev === 'light' ? 'dark' : 'system';
      setSetting('theme_mode', next).catch(() => {});
      return next;
    });
  }, []);

  const colors = useMemo<ThemePalette>(() => {
    if (mode === 'light') return LIGHT_THEME;
    if (mode === 'dark') return DARK_THEME;
    return systemScheme === 'light' ? LIGHT_THEME : DARK_THEME;
  }, [mode, systemScheme]);

  const value = useMemo(
    () => ({ mode, colors, setMode, cycleMode }),
    [mode, colors, setMode, cycleMode]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}
