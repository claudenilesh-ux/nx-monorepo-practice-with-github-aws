/** @jest-environment jsdom */
import './uic-segmented';

it('is a group and moves focus between enabled buttons with the arrow keys', async () => {
  const seg = document.createElement('uic-segmented');
  seg.setAttribute('aria-label', 'View');
  seg.innerHTML = '<button aria-pressed="true">Preview</button><button disabled>Off</button><button aria-pressed="false">Canvas</button>';
  document.body.append(seg);
  await (seg as import('./uic-segmented').UicSegmented).updateComplete;
  expect(seg.getAttribute('role')).toBe('group');
  const [a, , c] = seg.querySelectorAll('button');
  a.focus();
  a.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  expect(document.activeElement).toBe(c);
  c.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  expect(document.activeElement).toBe(a);
  seg.remove();
});
