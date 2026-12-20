"use client";
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { backdropMode, type FlowScreen } from '@nx-learning/canvas-core';
import { FlowBackdrop, motionAllowed, useFlowScreen } from '@nx-learning/canvas-web';
import { usePrefs } from './personal';
import { THEME_COOKIE, type Theme } from './theme-cookie';

// V3.01 LI-1: the V2 look. "clear-glass" is UI-23 Clear Glass; "classic" is the pre-V3 look (v2.scss keeps its values
// until LI-10), so changing this one line is the rollback. Canvas colours are the same in both.
export const LOOK = 'clear-glass' as 'classic' | 'clear-glass';

const ThemeContext = createContext<{ theme: Theme; toggle: () => void; set: (theme: Theme, from?: Element) => void }>({ theme: 'light', toggle: () => undefined, set: () => undefined });
export const useV2Theme = () => useContext(ThemeContext);

/** The V2 token scope. The server renders the initial theme, so there is no flash or hydration difference. */
/** Parks the Flow backdrop's body for the screen on show (UI-23 §4.5). */
function FlowScreenOf({ screen }: { screen: FlowScreen }) { useFlowScreen(screen); return null; }

/**
 * The V2 token scope. The server renders the initial theme, so there is no flash or hydration difference. With the
 * Clear Glass look it also holds the one Flow backdrop (UI-23 §4) behind every V2 screen, under the person's Motion.
 */
export function V2Theme({ initial, screen, children }: { initial: Theme; screen?: FlowScreen; children: React.ReactNode }) {
  const [theme, setTheme] = useState(initial);
  const root = useRef<HTMLDivElement>(null);
  const { motion, animatedBackground } = usePrefs();
  const mode = backdropMode({ motion, animatedBackground }, false); // the backdrop reads the system's reduced motion itself
  // Popovers that portal to <body> (Clerk account menu) sit outside the wrapper below. Removed on leaving V2.
  useEffect(() => {
    const { dataset } = document.body;
    dataset.ui = 'v2';
    dataset.theme = theme;
    dataset.look = LOOK;
    return () => { delete dataset.ui; delete dataset.theme; delete dataset.look; };
  }, [theme]);
  const set = (next: Theme, from?: Element) => {
    // V3.01 LI-9 (02 §3): a clip reveal from the control, where View Transitions exist and motion is allowed
    const reveal = from && LOOK === 'clear-glass' && 'startViewTransition' in document && motionAllowed();
    if (reveal) {
      const r = from.getBoundingClientRect(), style = document.documentElement.style;
      style.setProperty('--li-reveal-x', `${r.left + r.width / 2}px`); style.setProperty('--li-reveal-y', `${r.top + r.height / 2}px`);
      document.startViewTransition(() => flushSync(() => setTheme(next)));
    } else setTheme(next);
    // If cookies are refused the theme still switches for this visit.
    try { document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`; } catch { /* not persisted */ }
  };
  const toggle = () => set(theme === 'light' ? 'dark' : 'light');
  return <ThemeContext.Provider value={{ theme, toggle, set }}><div ref={root} data-ui="v2" data-theme={theme} data-look={LOOK} data-motion={motion} className="v2-root">
    {LOOK === 'clear-glass' && <FlowBackdrop root={() => root.current} dark={theme === 'dark'} reduced={mode.still} calm={mode.calm} />}
    {screen && <FlowScreenOf screen={screen} />}
    {children}
  </div></ThemeContext.Provider>;
}
