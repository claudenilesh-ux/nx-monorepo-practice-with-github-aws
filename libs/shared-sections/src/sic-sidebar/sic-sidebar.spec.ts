/** @jest-environment jsdom */
import './sic-sidebar';
import type { SicSidebar } from './sic-sidebar';

it('requests a close and one creation intent while preserving controlled tab state', async () => {
  const sidebar = document.createElement('sic-sidebar') as SicSidebar;
  sidebar.isOpen = true;
  sidebar.activeTab = 'shared';
  document.body.append(sidebar);
  await sidebar.updateComplete;
  let closes = 0;
  let creates = 0;
  sidebar.addEventListener('sidebar-close', () => closes++);
  sidebar.addEventListener('project-create', () => creates++);
  sidebar.shadowRoot?.querySelector('uic-icon-button')?.click();
  sidebar.shadowRoot?.querySelector('uic-button')?.click();
  expect(closes).toBe(1);
  expect(creates).toBe(1);
  expect(sidebar.activeTab).toBe('shared');
  sidebar.remove();
});

it('shows an optional brand above the header and leaves row and tab styling to overridable properties', async () => {
  const sidebar = document.createElement('sic-sidebar') as SicSidebar;
  sidebar.projects = [{ id: 'p', name: 'Mine', slug: 'mine' }];
  const brand = document.createElement('span');
  brand.slot = 'brand';
  sidebar.append(brand);
  document.body.append(sidebar);
  await sidebar.updateComplete;
  const slot = sidebar.shadowRoot?.querySelector<HTMLSlotElement>('slot[name="brand"]');
  expect(slot?.assignedElements()).toEqual([brand]);
  expect(slot?.nextElementSibling?.tagName).toBe('HEADER');
  // Consumers that set nothing keep the segmented tabs and the tinted, marked selection.
  const css = (tag: string) => String((customElements.get(tag) as unknown as { styles: unknown }).styles);
  for (const fallback of ['var(--tabs-track,var(--bg-hover))', 'var(--tabs-item-flex,1)', 'var(--tabs-selected-border,0)', 'var(--tabs-selected-background,var(--bg-base))']) expect(css('uic-tabs')).toContain(fallback);
  for (const fallback of ['var(--list-selected-background,color-mix(', 'var(--list-selected-marker,block)', 'var(--list-selected-shadow,none)', 'var(--list-selected-weight,inherit)', 'var(--list-padding,var(--space-1) var(--space-3))', 'var(--list-spacing,0)', 'var(--list-label-space,normal)', 'var(--list-label-overflow,visible)', 'var(--touch-target,var(--list-label-height,auto))']) expect(css('uic-list-item')).toContain(fallback);
  expect(css('uic-tabs')).toContain('var(--tabs-margin,var(--space-3) 0)');
  // Consumers restyle the sidebar chrome through parts; defaults stay in the component.
  expect([...(sidebar.shadowRoot?.querySelectorAll('[part]') ?? [])].map(node => node.getAttribute('part'))).toEqual(['header', 'heading', 'close', 'body', 'footer']);
  // A truncated name stays fully available, and selection is exposed to assistive technology.
  sidebar.selectedId = 'p';
  await sidebar.updateComplete;
  const row = sidebar.shadowRoot?.querySelector('uic-list-item') as HTMLElement & { updateComplete: Promise<boolean> };
  await row.updateComplete;
  const label = row.shadowRoot?.querySelector('.label');
  expect([label?.textContent?.trim(), label?.getAttribute('title'), label?.getAttribute('aria-current')]).toEqual(['Mine', 'Mine', 'true']);
  sidebar.remove();
});
