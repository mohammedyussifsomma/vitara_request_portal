'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';

export type PortalTheme = 'dark' | 'light' | 'forest';

interface ThemeContextValue {
  theme: PortalTheme;
  setTheme: (theme: PortalTheme) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'dark',
  setTheme: () => {},
});

const STORAGE_KEY = 'vitara_portal_theme';

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<PortalTheme>('dark');

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY) as PortalTheme | null;
      if (saved === 'dark' || saved === 'light' || saved === 'forest') {
        setThemeState(saved);
        document.documentElement.setAttribute('data-theme', saved);
      }
    } catch {
      // Ignore storage errors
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
