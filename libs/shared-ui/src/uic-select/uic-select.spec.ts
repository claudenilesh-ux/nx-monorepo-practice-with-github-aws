/** @jest-environment jsdom */
import './uic-select';
import type { UicSelect } from './uic-select';

const make = async () => {
  const select = document.createElement('uic-select') as UicSelect;
  select.label = 'Story';
  select.value = 'web';
  select.innerHTML = '<option value="web" data-meta="6 scenes">How a web page loads</option><option value="kafka" disabled>How Kafka moves an event</option><option value="cdn">What a CDN does</option>';
  document.body.append(select);
  await select.updateComplete;
  const root = select.shadowRoot as ShadowRoot;
  const trigger = root.querySelector('[role=combobox]') as HTMLButtonElement;
  const key = async (k: string) => { trigger.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); await select.updateComplete; };
  return { select, trigger, key, options: () => [...root.querySelectorAll<HTMLElement>('[role=option]')] };
};

afterEach(() => { document.body.innerHTML = ''; });

it('shows the selected option, names the combobox and lists options with meta only when open', async () => {
  const { trigger, options, key } = await make();
  expect(trigger.textContent).toContain('How a web page loads');
  expect(trigger.getAttribute('aria-label')).toBe('Story');
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
  expect(options()).toHaveLength(0);
  await key('ArrowDown');
  expect(trigger.getAttribute('aria-expanded')).toBe('true');
  expect(options().map(o => o.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false']);
  expect(options()[0].textContent).toContain('6 scenes');
  expect(options()[1].getAttribute('aria-disabled')).toBe('true');
  expect(trigger.getAttribute('aria-activedescendant')).toBe('option-0');
});

it('keyboard skips disabled options, Enter selects and emits uic-change, Escape closes without change', async () => {
  const { select, trigger, key } = await make();
  const changes: string[] = [];
  select.addEventListener('uic-change', (event) => changes.push((event as CustomEvent<{ value: string }>).detail.value));
  await key('Enter');
  await key('ArrowDown');
  expect(trigger.getAttribute('aria-activedescendant')).toBe('option-2');
  await key('Escape');
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
  expect(changes).toEqual([]);
  await key('ArrowDown');
  await key('End');
  await key('Enter');
  expect(changes).toEqual(['cdn']);
  expect(select.value).toBe('cdn');
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
});

it('clicking an option selects it; an outside pointerdown closes; disabled never opens', async () => {
  const { select, trigger, options } = await make();
  trigger.click(); await select.updateComplete;
  options()[2].click(); await select.updateComplete;
  expect(select.value).toBe('cdn');
  trigger.click(); await select.updateComplete;
  document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  await select.updateComplete;
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
  select.disabled = true; await select.updateComplete;
  trigger.click(); await select.updateComplete;
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
});
