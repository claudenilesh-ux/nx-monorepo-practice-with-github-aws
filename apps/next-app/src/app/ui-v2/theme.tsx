"use client";
import { createContext, useContext, useEffect, useState } from 'react';
import { THEME_COOKIE, type Theme } from './theme-cookie';

const ThemeContext = createContext<{ theme: Theme; toggle: () => void }>({ theme: 'light', toggle: () => undefined });
export const useV2Theme = () => useContext(ThemeContext);

/** The V2 token scope. The server renders the initial theme, so there is no flash or hydration difference. */
export function V2Theme({ initial, children }: { initial: Theme; children: React.ReactNode }) {
  const [theme, setTheme] = useState(initial);
  // Popovers that portal to <body> (Clerk account menu) sit outside the wrapper below. Removed on leaving V2.
  useEffect(() => {
    const { dataset } = document.body;
    dataset.ui = 'v2';
    dataset.theme = theme;
    return () => { delete dataset.ui; delete dataset.theme; };
  }, [theme]);
  const toggle = () => {
    const next = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    // If cookies are refused the theme still switches for this visit.
    try { document.cookie = `${THEME_COOKIE}=${next}; path=/ui-v2; max-age=31536000; samesite=lax`; } catch { /* not persisted */ }
  };
  return <ThemeContext.Provider value={{ theme, toggle }}><div data-ui="v2" data-theme={theme} className="v2-root">{children}</div></ThemeContext.Provider>;
}
