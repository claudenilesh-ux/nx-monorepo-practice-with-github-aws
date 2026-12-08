// Archloom V2 design tokens as data, for code that cannot read CSS (React Native, canvas drawing).
// The web owner is v2.scss (+ _spacing, _radius, _typography); tokens.spec.ts fails when the two disagree.
// Roles follow the platform-neutral map in the v2.scss header.

const light = {
  app: '#f7f7f8', // --bg-base
  surface: '#ffffff', // --bg-surface
  selected: '#eef0f6', // --bg-hover
  overlay: 'rgb(23 36 84 / 44%)', // --bg-overlay
  primary: '#fc575b', // --accent-primary
  primaryHover: '#ff777a', // --accent-hover
  copilot: '#6d28d9', // --accent-copilot
  focus: '#2463eb', // --focus-ring
  textPrimary: '#172454', // --text-primary
  textSecondary: '#5d6b82', // --text-muted
  textOnPrimary: '#172454', // --text-on-accent
  divider: '#e8eaec', // --border-default
  danger: '#b91c1c', // --state-error
  dangerContrast: '#ffffff', // --state-error-contrast
  success: '#15803d', // --state-success
  learning: '#2463eb', // --learning
  canvas: '#ffffff', // --canvas-bg
  canvasDot: '#c5cbd4', // --canvas-dot
  controlBorder: '#7c879c', // --control-border
};

export type ColorRole = keyof typeof light;
export type Palette = Record<ColorRole, string>;

// dark overrides only what [data-theme="dark"] overrides; the rest is the light value
const dark: Palette = {
  ...light,
  app: '#252525',
  surface: '#181818',
  selected: '#303030',
  overlay: 'rgb(0 0 0 / 60%)',
  copilot: '#a88bfa',
  focus: '#80aaff',
  textPrimary: '#f5f5f5',
  textSecondary: '#a8b0be',
  divider: '#363636',
  danger: '#f87171',
  dangerContrast: '#172454',
  success: '#22c55e',
  learning: '#80aaff',
  canvas: '#0d0d0d',
  canvasDot: '#555555',
  controlBorder: '#737373',
};

// role -> the CSS variable that carries it on the web
export const cssVar: Record<ColorRole, `--${string}`> = {
  app: '--bg-base',
  surface: '--bg-surface',
  selected: '--bg-hover',
  overlay: '--bg-overlay',
  primary: '--accent-primary',
  primaryHover: '--accent-hover',
  copilot: '--accent-copilot',
  focus: '--focus-ring',
  textPrimary: '--text-primary',
  textSecondary: '--text-muted',
  textOnPrimary: '--text-on-accent',
  divider: '--border-default',
  danger: '--state-error',
  dangerContrast: '--state-error-contrast',
  success: '--state-success',
  learning: '--learning',
  canvas: '--canvas-bg',
  canvasDot: '--canvas-dot',
  controlBorder: '--control-border',
};

export const tokens = {
  color: { light: light as Palette, dark },
  font: {
    application: '"Plus Jakarta Sans", sans-serif', // --font-sans (V2)
    handwritten: '"Excalifont", cursive', // --font-handwritten
    serif: '"Instrument Serif", Georgia, serif', // lesson content only (Serif look, Spotlight subtitles)
    sizeMd: 14, // --font-size-md (V2)
    sizeLg: 20, // --font-size-lg (V2)
    lineHeight: 1.5, // --line-height-normal
    files: {
      application: 'PlusJakartaSans-wght.ttf',
      handwritten: 'Excalifont-Regular-a88b72a24fb54c9f94e3b5fdaa7481c9.woff2', // Latin subset; other subsets in v2.scss
      serif: 'InstrumentSerif-Regular.ttf',
      serifItalic: 'InstrumentSerif-Italic.ttf',
    },
  },
  space: { 1: 4, 2: 8, 3: 12, 4: 16, 5: 24, 6: 32, 7: 48, 8: 64 }, // --space-N
  radius: { sm: 4, md: 8, lg: 12, xl: 16, full: 9999, panel: 14 }, // --radius-*
  size: {
    controlHeight: 36,
    railWidth: 46,
    sidebarWidth: 242,
    panelWidth: 380,
    shellGap: 10,
    iconMd: 19,
    borderWidth: 1,
    focusWidth: 2,
    // below 768 px wide (max-width: 767px)
    compact: { controlHeight: 44, touchTarget: 44, shellGap: 8, railWidth: 44, sidebarWidth: 320 },
  },
} as const;

export type Theme = 'light' | 'dark';
export const palette = (theme: Theme): Palette => tokens.color[theme];
