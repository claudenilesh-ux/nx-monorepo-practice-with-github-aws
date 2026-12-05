/** @jest-environment jsdom */
import './uic-icon-button';

it('exposes the controlled expanded state on its native button', async () => {
  const button = document.createElement('uic-icon-button');
  button.setAttribute('expanded', 'true');
  document.body.append(button);
  await button.updateComplete;
  expect(button.shadowRoot?.querySelector('button')?.getAttribute('aria-expanded')).toBe('true');
  button.remove();
});

it('reflects the controlled pressed state and never toggles itself', async () => {
  const button = document.createElement('uic-icon-button');
  document.body.append(button);
  await button.updateComplete;
  const native = () => button.shadowRoot?.querySelector('button');
  expect(native()?.hasAttribute('aria-pressed')).toBe(false);
  button.pressed = false;
  await button.updateComplete;
  expect(native()?.getAttribute('aria-pressed')).toBe('false');
  native()?.click();
  await button.updateComplete;
  expect(native()?.getAttribute('aria-pressed')).toBe('false');
  button.setAttribute('pressed', 'true');
  await button.updateComplete;
  expect(native()?.getAttribute('aria-pressed')).toBe('true');
  button.remove();
});
