import type { DetailedHTMLProps, ElementType, HTMLAttributes } from 'react';

/**
 * UI-25: React names for the UIC form controls (Lit custom elements from @nx-learning/shared-ui, registered before the
 * workspace renders). Each takes the caller's own children: `<option>`s for Select, `<button aria-pressed>`s for
 * Segmented, `<button role="menuitem">`s for Menu.
 */
type Props = DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement>;
export type UicChange = CustomEvent<{ value: string }>;
export const Select = 'uic-select' as ElementType<Props & { label: string; value: string; heading?: string; disabled?: boolean; 'onuic-change'?: (event: UicChange) => void }>;
export const Segmented = 'uic-segmented' as ElementType<Props>;
export const Menu = 'uic-menu' as ElementType<Props & { 'onuic-close'?: () => void }>;
