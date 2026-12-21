'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';

export type PortalTheme = 'vitara-light' | 'forest-dark' | 'moss-dark';

interface ThemeContextValue {
  theme: PortalTheme;
  setTheme: (theme: PortalTheme) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'vitara-light',
  setTheme: () => {},
});

const STORAGE_KEY = 'vitara_portal_theme_v2';

function normalizeTheme(raw: string | null): PortalTheme | null {
  if (raw === 'vitara-light' || raw === 'light') return 'vitara-light';
  if (raw === 'forest-dark' || raw === 'forest') return 'forest-dark';
  if (raw === 'moss-dark' || raw === 'dark') return 'moss-dark';
  return null;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<PortalTheme>('vitara-light');

  useEffect(() => {
    try {
      const saved = normalizeTheme(localStorage.getItem(STORAGE_KEY));
      const next = saved ?? 'vitara-light';
      setThemeState(next);
      document.documentElement.setAttribute('data-theme', next);
    } catch {
      document.documentElement.setAttribute('data-theme', 'vitara-light');
    }
  }, []);

  const setTheme = (next: PortalTheme) => {
    setThemeState(next);
    document.documentElement.setAttribute('data-theme', next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  };

  return (
    <ThemeContext.Provider value={{ theme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
