export const THEME_COOKIE = 'archloom-v2-theme';
export type Theme = 'light' | 'dark';

/** A non-sensitive UI preference; anything unknown or missing means light. */
export const readTheme = (value: string | undefined): Theme => (value === 'dark' ? 'dark' : 'light');
