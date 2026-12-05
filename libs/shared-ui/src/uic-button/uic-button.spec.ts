import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { uicButtonStyles } from './uic-button.styles';

const read = (file: string) => readFileSync(resolve(process.cwd(), '../design-tokens/src', file), 'utf8');
const v1 = read('_colors.scss');
const v2 = read('v2.scss');
const block = (selector: string) => v2.split(`\n${selector} {`)[1]?.split('\n}')[0] ?? '';
const themes = [
  ['V1', v1],
  ['V2 light', block('[data-ui="v2"]')],
  ['V2 dark', block('[data-ui="v2"][data-theme="dark"]')],
];

it.each(themes)('uses design tokens with AA contrast for the destructive button: %s', (_name, tokens) => {
  const rule = uicButtonStyles.cssText.match(/button\.destructive\s*\{([^}]+)\}/)?.[1] ?? '';
  const [, preferred, fallback] = rule.match(/(?<![\w-])color:\s*var\((--[\w-]+),\s*var\((--[\w-]+)\)\)/) ?? [];
  const background = rule.match(/background:\s*var\((--[\w-]+)\)/)?.[1];
  const token = (name: string | undefined) => tokens.match(new RegExp(`${name}:\\s*#([0-9a-f]{6})`, 'i'))?.[1];
  const luminance = (value: string | undefined) => {
    if (!value) throw new Error('Missing color token');
    const channels = [0, 2, 4].map(index => parseInt(value.slice(index, index + 2), 16) / 255)
      .map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  };
  // V1 does not define the override, so it keeps the text-on-accent fallback. V2 dark inherits V2 light's accent text.
  const foreground = token(preferred) ?? token(fallback);
  const colors = [luminance(foreground), luminance(token(background))].sort((a, b) => a - b);
  expect((colors[1] + 0.05) / (colors[0] + 0.05)).toBeGreaterThanOrEqual(4.5);
});
