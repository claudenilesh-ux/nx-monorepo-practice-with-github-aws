// tokens.ts must say what the stylesheets say: every value matches, and every V2 variable is mapped or listed as web-only.
// SCSS_DIR lets a run point at a scratch copy (used to prove a changed value fails).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cssVar, tokens, type ColorRole } from './tokens';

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
  '--shell-gap': px(tokens.size.shellGap),
  '--control-height': px(tokens.size.controlHeight),
  '--icon-md': px(tokens.size.iconMd),
};
// V2 variables native and canvas code do not need: aliases of other variables, the shadow-root font shorthand, and
// the V1 glow layers V2 turns off
const WEB_ONLY = ['--control-border-hover', '--control-border-error', '--control-placeholder', '--control-font', '--canvas-cyan-glow', '--canvas-purple-glow'];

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
