// tokens.ts must say what the stylesheets say: every value matches, and every V2 variable is mapped or listed as web-only.
// SCSS_DIR lets a run point at a scratch copy (used to prove a changed value fails).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cssVar, rnColor, tokens, type ColorRole } from './tokens';

const here = join(process.cwd(), 'src'); // jest runs with cwd libs/design-tokens (ESM: no __dirname)
const dir = process.env['SCSS_DIR'] ?? here;
const read = (f: string) => readFileSync(join(dir, f), 'utf8');

// the `--name: value;` lines directly inside the first block that opens with `head`
function vars(text: string, head: string): Map<string, string> {
  const start = text.indexOf(head);
  if (start < 0) throw new Error(`block not found: ${head}`);
  let depth = 0, i = text.indexOf('{', start), body = '';
  for (; i < text.length; i++) {
    const c = text[i];
    if (c === '{') { depth++; if (depth === 1) continue; }
    if (c === '}' && --depth === 0) break;
    if (depth === 1) body += c;
  }
  const out = new Map<string, string>();
  for (const m of body.matchAll(/^\s*(--[\w-]+)\s*:\s*([^;]+);/gm)) out.set(m[1], m[2].trim());
  return out;
}

const v2 = read('v2.scss');
const lightCss = vars(v2, '[data-ui="v2"] {');
const darkCss = vars(v2, '[data-ui="v2"][data-theme="dark"] {');
const compactCss = vars(v2.slice(v2.indexOf('@media (max-width: 767px)')), '[data-ui="v2"] {');
const spacingCss = vars(read('_spacing.scss'), ':root {');
const radiusCss = vars(read('_radius.scss'), ':root {');
const typeCss = vars(read('_typography.scss'), ':root {');

const px = (n: number) => `${n}px`;
// non-colour V2 variables and their token values
const sizes: Record<string, string> = {
  '--font-sans': tokens.font.application,
  '--font-handwritten': tokens.font.handwritten,
  '--font-size-md': px(tokens.font.sizeMd),
  '--font-size-lg': px(tokens.font.sizeLg),
  '--radius-panel': px(tokens.radius.panel),
  '--rail-width': px(tokens.size.railWidth),
  '--sidebar-width': px(tokens.size.sidebarWidth),
  '--panel-width': px(tokens.size.panelWidth),
  '--page-max': px(tokens.size.pageMax),
  '--shell-gap': px(tokens.size.shellGap),
  '--control-height': px(tokens.size.controlHeight),
  '--icon-md': px(tokens.size.iconMd),
  // V3.01 motion (spec 02 §2.1-2.4)
  ...Object.fromEntries(Object.entries(tokens.motion.dur).map(([k, ms]) => [`--dur-${k}`, `${ms}ms`])),
  ...Object.fromEntries(Object.entries(tokens.motion.ease).map(([k, b]) => [`--ease-${k}`, `cubic-bezier(${b.join(', ')})`])),
  ...Object.fromEntries(Object.entries(tokens.motion.move).map(([k, n]) => [`--move-${k}`, px(n)])),
  '--stagger': `${tokens.motion.stagger}ms`,
};
// V2 variables native and canvas code do not need: aliases of other variables, the shadow-root font shorthand, and
// the V1 glow layers V2 turns off
const WEB_ONLY = ['--control-border-hover', '--control-border-error', '--control-placeholder', '--control-font', '--canvas-cyan-glow', '--canvas-purple-glow', '--state-warning-surface', '--state-warning-border', '--state-error-surface'];

const roles = Object.keys(cssVar) as ColorRole[];

test('light colours match v2.scss', () => {
  for (const r of roles) expect([cssVar[r], tokens.color.light[r]]).toEqual([cssVar[r], lightCss.get(cssVar[r])]);
});

test('dark colours match v2.scss (dark overrides, the rest inherited from light)', () => {
  for (const r of roles) expect([cssVar[r], tokens.color.dark[r]]).toEqual([cssVar[r], darkCss.get(cssVar[r]) ?? lightCss.get(cssVar[r])]);
});

test('dark block sets nothing tokens.ts does not know', () => {
  const known = new Set<string>(Object.values(cssVar));
  expect([...darkCss.keys()].filter((v) => !known.has(v))).toEqual([]);
});

test('sizes and fonts match v2.scss', () => {
  for (const [v, want] of Object.entries(sizes)) expect([v, want]).toEqual([v, lightCss.get(v)]);
});

test('every V2 variable is mapped or listed as web-only', () => {
  const known = new Set<string>([...Object.values(cssVar), ...Object.keys(sizes), ...WEB_ONLY]);
  expect([...lightCss.keys()].filter((v) => !known.has(v))).toEqual([]);
});

test('compact (max-width: 767px) sizes match', () => {
  const c = tokens.size.compact;
  expect(Object.fromEntries(compactCss)).toEqual({
    '--control-height': px(c.controlHeight), '--touch-target': px(c.touchTarget), '--shell-gap': px(c.shellGap),
    '--rail-width': px(c.railWidth), '--sidebar-width': px(c.sidebarWidth),
  });
});

test('base spacing, radius, borders and line height match the partials', () => {
  for (const [k, n] of Object.entries(tokens.space)) expect([k, px(n)]).toEqual([k, spacingCss.get(`--space-${k}`)]);
  for (const k of ['sm', 'md', 'lg', 'xl', 'full'] as const) expect([k, px(tokens.radius[k])]).toEqual([k, radiusCss.get(`--radius-${k}`)]);
  expect(px(tokens.size.borderWidth)).toBe(spacingCss.get('--border-width'));
  expect(px(tokens.size.focusWidth)).toBe(spacingCss.get('--focus-width'));
  expect(String(tokens.font.lineHeight)).toBe(typeCss.get('--line-height-normal'));
});

test('every font file named exists, with its licence', () => {
  for (const f of Object.values(tokens.font.files)) expect([f, existsSync(join(here, 'fonts', f))]).toEqual([f, true]);
  for (const l of ['PlusJakartaSans-OFL.txt', 'Excalifont-OFL.txt', 'InstrumentSerif-OFL.txt']) expect(existsSync(join(here, 'fonts', l))).toBe(true);
});

// ---- V3.01 LI-1: Clear Glass (UI-23 r26), selected by data-look="clear-glass" ----
const clearCss = vars(v2, '[data-ui="v2"][data-look="clear-glass"] {');
const clearDarkCss = vars(v2, '[data-ui="v2"][data-look="clear-glass"][data-theme="dark"] {');
const reducedCss = vars(v2.slice(v2.indexOf('@media (prefers-reduced-motion: reduce)')), '[data-ui="v2"] {');
const canvasRoles = roles.filter((r) => r.startsWith('canvas'));
// Clear Glass variables that are not colour roles: the page gradient, glass, display and reading type, the focus ring
const CLEAR_ONLY = ['--bg-ground', '--glass-fill', '--glass-fill-small', '--glass-fill-strong', '--glass-sheen', '--glass-rim', '--glass-rim-solid', '--glass-highlight', '--glass-shadow', '--glass-blur', '--glass-solid',
  '--display-size', '--display-weight', '--display-tracking', '--reading-size', '--reading-line-height', '--reading-measure', '--focus-ring-width', '--focus-ring-offset'];

test('Clear Glass light colours match v2.scss (unset roles keep the classic value)', () => {
  for (const r of roles) expect([cssVar[r], tokens.look.clearGlass.light[r]]).toEqual([cssVar[r], clearCss.get(cssVar[r]) ?? lightCss.get(cssVar[r])]);
});

test('Clear Glass dark colours match v2.scss, cascading classic dark < Clear Glass light < Clear Glass dark', () => {
  for (const r of roles) {
    const css = clearDarkCss.get(cssVar[r]) ?? clearCss.get(cssVar[r]) ?? darkCss.get(cssVar[r]) ?? lightCss.get(cssVar[r]);
    expect([cssVar[r], tokens.look.clearGlass.dark[r]]).toEqual([cssVar[r], css]);
  }
  // every colour the light block sets, the dark block sets again, so no light colour leaks into dark
  const SAME_IN_DARK = ['--glass-blur', '--display-size', '--display-weight', '--display-tracking', '--reading-size', '--reading-line-height', '--reading-measure', '--focus-ring-width', '--focus-ring-offset'];
  expect([...clearDarkCss.keys()].sort()).toEqual([...clearCss.keys()].filter((v) => !SAME_IN_DARK.includes(v)).sort());
});

test('canvas roles are pinned: no look sets them, and both looks give the classic values', () => {
  for (const r of canvasRoles) {
    expect([...clearCss.keys(), ...clearDarkCss.keys()]).not.toContain(cssVar[r]);
    expect(tokens.look.clearGlass.light[r]).toBe(tokens.color.light[r]);
    expect(tokens.look.clearGlass.dark[r]).toBe(tokens.color.dark[r]);
  }
  // today's values (V2.03 diagrams, the stroke saved into new connections)
  expect([tokens.color.light.canvasAccent, tokens.color.light.canvasInk, tokens.color.light.canvasNodeSurface, tokens.color.light.canvasNodeBorder]).toEqual(['#fc575b', '#172454', '#ffffff', '#e8eaec']);
});

test('the classic values of the new roles are the colours their call sites showed before V3', () => {
  const L = tokens.color.light, D = tokens.color.dark;
  expect([L.action, L.actionHover, L.textOnAction, L.indicator]).toEqual([L.primary, L.primaryHover, L.textOnPrimary, L.primary]);
  expect([D.action, D.indicator, L.textDisplay, L.textFaint, D.textDisplay, D.textFaint]).toEqual([D.primary, D.primary, L.textPrimary, L.textSecondary, D.textPrimary, D.textSecondary]);
});

test('Clear Glass blocks set only colour roles and the Clear Glass variables', () => {
  const known = new Set<string>([...Object.values(cssVar), ...CLEAR_ONLY]);
  expect([...clearCss.keys(), ...clearDarkCss.keys()].filter((v) => !known.has(v))).toEqual([]);
});

test('glass and type tokens match v2.scss', () => {
  for (const [theme, css] of [['light', clearCss], ['dark', clearDarkCss]] as const) {
    const g = tokens.glass[theme];
    expect([css.get('--glass-fill'), css.get('--glass-fill-small'), css.get('--glass-fill-strong'), css.get('--glass-rim'), css.get('--glass-rim-solid'), css.get('--glass-solid')]).toEqual([g.fill, g.fillSmall, g.fillStrong, g.rim, g.rimSolid, g.solid]);
  }
  const { display, reading } = tokens.type;
  expect([clearCss.get('--display-size'), clearCss.get('--display-weight'), clearCss.get('--display-tracking')]).toEqual([px(display.size), String(display.weight), `${display.tracking}em`]);
  expect([clearCss.get('--reading-size'), clearCss.get('--reading-line-height'), clearCss.get('--reading-measure')]).toEqual([px(reading.size), String(reading.lineHeight), `${reading.measureEm}em`]);
});

test('reduced motion: no travel, and every transition at most the reduced duration', () => {
  for (const k of Object.keys(tokens.motion.move)) expect([k, reducedCss.get(`--move-${k}`)]).toEqual([k, '0px']);
  for (const k of ['quick', 'standard', 'gentle', 'scene']) expect([k, reducedCss.get(`--dur-${k}`)]).toEqual([k, `${tokens.motion.reducedDur}ms`]);
});

// ---- mobile parity (apps/mobile/src/theme.ts), read as text: no React Native runtime is loaded here ----
const themeTs = readFileSync(join(process.cwd(), '../../apps/mobile/src/theme.ts'), 'utf8');
const objectKeys = (name: string) => {
  const m = themeTs.match(new RegExp(`const ${name}(?:: typeof LIGHT)? = \\{([\\s\\S]*?)\\n\\};`));
  if (!m) throw new Error(`${name} not found in theme.ts`);
  return [...m[1].matchAll(/(\w+):\s*"/g)].map((k) => k[1]).sort();
};

test('mobile: theme.ts takes Clear Glass and motion from these tokens (one source, no copied values)', () => {
  expect(themeTs).toMatch(/import \{ tokens \} from "@nx-learning\/design-tokens";/);
  expect(themeTs).toContain('{ ...LIGHT, ...tokens.mobile.clearGlass.light }');
  expect(themeTs).toContain('{ ...DARK, ...tokens.mobile.clearGlass.dark }');
  expect(themeTs).toContain('export const M = tokens.motion;');
  expect(themeTs).toMatch(/export const LOOK = "(classic|clear-glass)" as "classic" \| "clear-glass";/);
});

test('mobile: classic and Clear Glass sets have the same keys', () => {
  const classic = objectKeys('LIGHT');
  expect(objectKeys('DARK')).toEqual(classic);
  for (const theme of ['light', 'dark'] as const) expect([theme, Object.keys(tokens.mobile.clearGlass[theme]).filter((k) => !classic.includes(k))]).toEqual([theme, []]);
});

test('mobile: Clear Glass colours are the web roles, in a form React Native parses', () => {
  for (const theme of ['light', 'dark'] as const) {
    const m = tokens.mobile.clearGlass[theme], p = tokens.look.clearGlass[theme], g = tokens.glass[theme];
    expect([m.base, m.surface, m.text, m.muted, m.accent, m.onAccent, m.inverse, m.onInverse, m.indicator, m.error, m.mint, m.learning, m.control])
      .toEqual([p.app, p.surface, p.textPrimary, p.textSecondary, p.primary, p.textOnPrimary, p.action, p.textOnAction, p.indicator, p.danger, p.success, p.learning, p.controlBorder]);
    expect([m.border, m.glass, m.glassSmall, m.glassStrong, m.rim]).toEqual([p.divider, g.fill, g.fillSmall, g.fillStrong, g.rim].map(rnColor));
    for (const v of Object.values(m)) expect(v).toMatch(/^(#[0-9a-f]{6}|rgba\(\d+,\d+,\d+,(0|1|0?\.\d+)\))$/);
  }
});

// LI-1 round 3 token amendments (developer-approved 18 Dec 2026): both were below WCAG AA 4.5:1 for text
const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

test('Clear Glass amendments: text on copilot and error text reach 4.5:1; classic keeps its values', () => {
  const CL = tokens.look.clearGlass.light, CD = tokens.look.clearGlass.dark;
  expect([CD.textOnCopilot, CL.danger]).toEqual(['#0f0f10', '#b42318']);
  expect(contrast(CD.textOnCopilot, CD.copilot)).toBeGreaterThanOrEqual(4.5);
  expect(contrast(CL.textOnCopilot, CL.copilot)).toBeGreaterThanOrEqual(4.5);
  for (const bg of [CL.app, CL.surface, '#fdeceb']) expect(contrast(CL.danger, bg)).toBeGreaterThanOrEqual(4.5);
  expect([tokens.color.light.textOnCopilot, tokens.color.dark.textOnCopilot, tokens.color.light.danger]).toEqual(['#ffffff', '#ffffff', '#b91c1c']);
});

test('mobile Clear Glass: dark text roles, and ink on filled status colours in both themes, reach 4.5:1', () => {
  const { light, dark } = tokens.mobile.clearGlass;
  for (const bg of [dark.base, dark.surface, dark.hover]) for (const fg of ['text', 'muted', 'faint', 'display', 'error', 'learning', 'mint', 'sun', 'violet'] as const) expect([fg, bg, contrast(dark[fg], bg) >= 4.5]).toEqual([fg, bg, true]);
  for (const m of [light, dark]) for (const fill of ['learning', 'mint', 'sun', 'error'] as const) expect([fill, contrast(m.onStatus, m[fill]) >= 4.5]).toEqual([fill, true]);
});

test('subject cards: white text over the scrim keeps its contrast on every cover colour; the web and iPhone use one scrim', () => {
  const { scrim } = tokens.subject, rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const over = (hex: string, tint: number[], a: number) => '#' + rgb(hex).map((c, n) => Math.round(c * (1 - a) + tint[n] * a).toString(16).padStart(2, '0')).join('');
  expect([scrim[0][1], scrim[1][0]]).toEqual([scrim[1][1], 0.6]); // even behind the tag and title
  for (const s of ['nature', 'systems', 'science', 'neutral'] as const) for (const [k, hex] of Object.entries(tokens.subject[s])) {
    const under = over(hex, rgb(tokens.subject[s].deep), scrim[0][1]);
    expect([s, k, contrast('#ffffff', under) >= 3]).toEqual([s, k, true]);
    expect(['tag', s, k, contrast('#ffffff', over(under, [0, 0, 0], 0.2)) >= 4.5]).toEqual(['tag', s, k, true]); // the tag's own 20 % black fill
  }
  const read = (path: string) => readFileSync(join(process.cwd(), '../..', path), 'utf8');
  const stops = [...read('apps/next-app/src/app/ui-v2/personal-home.css').matchAll(/var\(--subject-deep\) (\d+)%, transparent\) (\d+)%/g)].map((m) => [Number(m[2]) / 100, Number(m[1]) / 100]);
  expect(stops).toEqual(scrim.map((x) => [...x]));
  expect(read('apps/mobile/src/living.tsx')).toContain('tokens.subject.scrim');
});
