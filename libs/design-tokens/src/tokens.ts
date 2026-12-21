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
  textOnCopilot: '#ffffff', // --text-on-copilot (text on a copilot fill; Clear Glass dark amends it, LI-1 round 3)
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
  // V3.01 LI-1 roles; classic values are today's colours
  action: '#fc575b', // --action-primary (primary action fill)
  actionHover: '#ff777a', // --action-hover
  textOnAction: '#172454', // --text-on-action
  indicator: '#fc575b', // --indicator (selected and current markers, progress)
  textDisplay: '#172454', // --text-display (display headings, light weight)
  textFaint: '#5d6b82', // --text-faint (eyebrows, metadata)
  warning: '#b45309', // --state-warning
  // the whiteboard's pinned roles (V3.01 LI-1): never part of a chrome look
  canvasNodeSurface: '#ffffff', // --canvas-node-surface
  canvasNodeBorder: '#e8eaec', // --canvas-node-border
  canvasInk: '#172454', // --canvas-ink
  canvasAccent: '#fc575b', // --canvas-accent
  canvasEdge: '#e8eaec', // --canvas-edge
  canvasSelect: '#2463eb', // --canvas-select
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
  textDisplay: '#f5f5f5',
  textFaint: '#a8b0be',
  warning: '#fbbf24',
  canvasNodeSurface: '#181818',
  canvasNodeBorder: '#363636',
  canvasInk: '#f5f5f5',
  canvasEdge: '#363636',
  canvasSelect: '#80aaff',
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
  textOnCopilot: '--text-on-copilot',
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
  action: '--action-primary',
  actionHover: '--action-hover',
  textOnAction: '--text-on-action',
  indicator: '--indicator',
  textDisplay: '--text-display',
  textFaint: '--text-faint',
  warning: '--state-warning',
  canvasNodeSurface: '--canvas-node-surface',
  canvasNodeBorder: '--canvas-node-border',
  canvasInk: '--canvas-ink',
  canvasAccent: '--canvas-accent',
  canvasEdge: '--canvas-edge',
  canvasSelect: '--canvas-select',
};

// V3.01 LI-1 Clear Glass (UI-23 r26 §2): the chrome roles it changes. Canvas roles are never part of a look.
type ChromeRole = Exclude<ColorRole, `canvas${string}`>;
const clearLight: Partial<Record<ChromeRole, string>> = {
  app: '#eceef0',
  surface: '#ffffff',
  selected: '#f1f1f2',
  overlay: 'rgb(15 15 16 / 36%)',
  primary: '#d4f55a',
  primaryHover: '#c9ea45',
  textOnPrimary: '#0f0f10',
  action: '#0f0f10',
  actionHover: '#2a2b2e',
  textOnAction: '#ffffff',
  indicator: '#0f0f10',
  focus: '#2463eb',
  textPrimary: '#0f0f10',
  textDisplay: '#44474d',
  textSecondary: '#53565c',
  textFaint: '#53565c',
  divider: 'rgb(15 15 16 / 8%)',
  controlBorder: '#8b8f97',
  textOnCopilot: '#ffffff',
  danger: '#b42318', // LI-1 round 3 amendment (was #d92d20: 4.15:1 on --bg-base)
  dangerContrast: '#ffffff',
  success: '#12813c',
  warning: '#b45309',
  learning: '#2463eb',
};
const clearDark: typeof clearLight = {
  app: '#0b0b0c',
  surface: '#151518',
  selected: '#1e1e22',
  overlay: 'rgb(0 0 0 / 60%)',
  primary: '#d4f55a',
  primaryHover: '#c9ea45',
  textOnPrimary: '#0c0c0e',
  action: '#f5f5f6',
  actionHover: '#d9dadd',
  textOnAction: '#0c0c0e',
  indicator: '#f5f5f6',
  focus: '#8ab4ff',
  textPrimary: '#f5f5f6',
  textDisplay: '#c3c6cc',
  textSecondary: '#a9acb4',
  textFaint: '#a9acb4',
  divider: 'rgb(255 255 255 / 9%)',
  controlBorder: '#8f939b',
  textOnCopilot: '#0f0f10', // LI-1 round 3 amendment: white on #a88bfa was 2.71:1
  danger: '#ff7a6e',
  dangerContrast: '#0c0c0e',
  success: '#4ade80',
  warning: '#fbbf24',
  learning: '#8ab4ff',
};

// Glass (UI-23 §3.1). blurIntensity: the expo-blur BlurView intensity matched to blur(30px) on iOS.
const glassLight = {
  fill: 'rgb(255 255 255 / 64%)', // --glass-fill (large panels, live blur)
  fillSmall: 'rgb(255 255 255 / 80%)', // --glass-fill-small (small controls, no blur)
  fillStrong: 'rgb(255 255 255 / 86%)', // --glass-fill-strong (over imagery)
  rim: 'rgb(255 255 255 / 92%)', // --glass-rim
  rimSolid: 'rgb(15 15 16 / 14%)', // --glass-rim-solid (glass parts inside an opaque panel)
  solid: '#ffffff', // --glass-solid (reduced transparency, no blur support)
};
const glassDark: typeof glassLight = {
  fill: 'rgb(30 30 34 / 62%)',
  fillSmall: 'rgb(30 30 34 / 82%)',
  fillStrong: 'rgb(22 22 26 / 88%)',
  rim: 'rgb(255 255 255 / 13%)',
  rimSolid: 'rgb(255 255 255 / 13%)',
  solid: '#1c1c20',
};

// Motion (spec 02 §2.1-2.4): one set for web (--dur-*, --ease-*, --move-*, --stagger) and mobile (theme.ts M)
const motion = {
  dur: { instant: 90, quick: 160, standard: 240, gentle: 360, scene: 520, ambient: 6000 }, // ms
  reducedDur: 120, // ms: every transition under reduced motion is a crossfade of at most this
  ease: { standard: [0.2, 0, 0, 1], enter: [0.16, 1, 0.3, 1], exit: [0.4, 0, 1, 1], emphasized: [0.3, 0, 0, 1.15] }, // cubic-bezier
  spring: { snappy: { damping: 22, stiffness: 260, mass: 1 }, standard: { damping: 24, stiffness: 180, mass: 1 }, gentle: { damping: 18, stiffness: 140, mass: 1 } },
  move: { xs: 4, sm: 8, md: 16, lg: 32 }, // px / pt
  stagger: 40, // ms per item
  staggerMax: 6, // items; later items appear without delay
  disabledOpacity: 0.4,
} as const;

// The Flow backdrop (UI-23 §4.1): decorative colours, never text or chrome roles. blur in px/pt; quarter: the web canvas
// draws at a quarter of the CSS size and the CSS blur softens it.
const flow = {
  light: { washA: '#b4b8bd', body: '#08090b', washB: '#c3c6ca', fold: '#ffffff', glow: '#c9ea45', bodyAlpha: 0.96, foldAlpha: 0.1, glowAlpha: 0.85 },
  dark: { washA: '#5a5d63', body: '#e4e6e9', washB: '#4a4d52', fold: '#ffffff', glow: '#d4f55a', bodyAlpha: 0.5, foldAlpha: 0.3, glowAlpha: 0.85 },
  blur: 30,
  quarter: 4,
} as const;

// Subject cards (UI-23 §3.2): the only colour in the chrome, drawn as a luminous field inside see-through glass.
// neutral: a project whose title matches no subject (spec 04 §3 "woven field in neutral tones").
const subject = {
  nature: { deep: '#2a8a78', luminous: '#5fd3b8', edge: '#2c6e58', pale: '#a8ead8', highlight: '#eef0e8' },
  systems: { deep: '#2b7f9a', luminous: '#6cc7dc', edge: '#2a5f7e', pale: '#a9dff0', highlight: '#eef2f6' },
  science: { deep: '#b8582e', luminous: '#f0a45a', edge: '#8a3a2a', pale: '#f7c99a', highlight: '#fbefe2' },
  neutral: { deep: '#5c6068', luminous: '#a3a8b0', edge: '#3f4248', pale: '#d4d7db', highlight: '#eef0f2' },
  scrim: ['rgb(10 12 14 / 45%)', 'rgb(10 12 14 / 45%)'], // title scrim: even to 60 % of the card, then fading (r26's 40/22 % left white titles under 3:1 on pale covers)
  titleShadow: 'rgb(0 0 0 / 28%)',
  shadow: 'rgb(16 18 24 / 16%)',
} as const;

export type Look = 'classic' | 'clear-glass';

// The mobile app's Clear Glass set (apps/mobile/src/theme.ts keys), built from the web roles above so both platforms
// show the same colours. Keys theme.ts has that no web role covers (soft tints, lines) are given here. Board paper and
// story palettes are not part of a look.
// React Native colours: CSS `rgb(r g b / a%)` written as `rgba(r,g,b,a)`
export const rnColor = (c: string) => c.replace(/^rgb\((\d+) (\d+) (\d+) \/ (\d+)%\)$/, (_, r, g, b, a) => `rgba(${r},${g},${b},${Number(a) / 100})`);
const mobileClear = (p: Palette, g: typeof glassLight, dark: boolean) => rnSet({
  base: p.app, surface: p.surface, hover: p.selected, text: p.textPrimary, muted: p.textSecondary, faint: p.textFaint, display: p.textDisplay,
  accent: p.primary, onAccent: p.textOnPrimary, accentSoft: dark ? '#2a3110' : '#f3fbd6',
  inverse: p.action, onInverse: p.textOnAction, action: p.action, onAction: p.textOnAction, indicator: p.indicator,
  border: p.divider, line: dark ? 'rgb(255 255 255 / 16%)' : 'rgb(15 15 16 / 14%)', control: p.controlBorder,
  error: p.danger, errorSoft: dark ? '#2c1a18' : '#fdeceb', errorLine: dark ? '#5c2a26' : '#f6c9c4',
  learning: p.learning, mint: p.success, warning: p.warning, sun: p.warning, violet: p.copilot,
  onStatus: p.dangerContrast, // text and icons on a filled learning, mint, sun or error colour (dark in the dark theme: the fills are bright there)
  tint: dark ? 'rgb(255 255 255 / 8%)' : 'rgb(15 15 16 / 5%)', glass: g.fill, glassSmall: g.fillSmall, glassStrong: g.fillStrong, glassSolid: g.solid, rim: g.rim,
});
function rnSet<T extends Record<string, string>>(set: T): T {
  return Object.fromEntries(Object.entries(set).map(([k, v]) => [k, rnColor(v)])) as T;
}

// The ARCHLOOM mark, option A "Arch Weft" (UI-23 V02, developer decision 2026-12-20): an ink tile, a white arch of two
// warp threads and one lime weft over the left warp and under the right. One source for the web rail, sign-in, the
// favicon and the iPhone icon; drawn in a 64-unit box. gap: an ink stroke under the weft that cuts the arch where the
// weft crosses over it.
const mark = {
  box: 64, tileRadius: 16, ink: '#0b0b0c', warp: '#ffffff', weft: '#d4f55a', width: 6, gapWidth: 11,
  rim: 'rgba(255,255,255,0.22)', rimWidth: 1.5, // dark grounds only: keeps the ink tile's edge
  arch: 'M21 50V30a11 11 0 0 1 22 0v20', gap: 'M15 38H27', weftPaths: ['M13 38H36.5', 'M49.5 38H51'],
} as const;

/** The mark as a standalone SVG document (favicon, app icon). */
export function markSvg(size = 64): string {
  const m = mark, line = (d: string, c: string, w: number, cap = 'round') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="${cap}" stroke-linejoin="round"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${m.box} ${m.box}"><rect width="${m.box}" height="${m.box}" rx="${m.tileRadius}" fill="${m.ink}"/>`
    + line(m.arch, m.warp, m.width) + line(m.gap, m.ink, m.gapWidth, 'butt') + m.weftPaths.map((d) => line(d, m.weft, m.width)).join('') + '</svg>';
}

export const tokens = {
  mark,
  color: { light: light as Palette, dark },
  look: {
    // the whole palette in Clear Glass: classic values for the roles it does not change (canvas, copilot)
    clearGlass: { light: { ...light, ...clearLight } as Palette, dark: { ...dark, ...clearDark } as Palette },
  },
  glass: { light: glassLight, dark: glassDark, blurIntensity: 40 },
  mobile: {
    clearGlass: {
      light: mobileClear({ ...light, ...clearLight } as Palette, glassLight, false),
      dark: mobileClear({ ...dark, ...clearDark } as Palette, glassDark, true),
    },
  },
  type: {
    display: { size: 44, weight: 300, tracking: -0.035, emphasisWeight: 700 }, // --display-*; tracking in em
    reading: { size: 16, lineHeight: 1.6, measureEm: 36 }, // --reading-*
  },
  motion,
  flow,
  subject,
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
    pageMax: 1180, // V3.01 Home: the centred content column on wide screens (UI-23 mock 21a)
    shellGap: 10,
    iconMd: 19,
    borderWidth: 1,
    focusWidth: 2,
    // below 768 px wide (max-width: 767px)
    compact: { controlHeight: 44, touchTarget: 44, shellGap: 8, railWidth: 44, sidebarWidth: 320 },
  },
} as const;

export type Theme = 'light' | 'dark';
export const palette = (theme: Theme, look: Look = 'classic'): Palette => (look === 'clear-glass' ? tokens.look.clearGlass : tokens.color)[theme];
