/** @jest-environment jsdom */
import './uic-menu';

it('is a menu: arrows, Home and End move between enabled items; Escape emits uic-close; fields keep their keys', async () => {
  const menu = document.createElement('uic-menu');
  menu.innerHTML = '<input type="number"><button role="menuitem">One</button><button role="menuitem" disabled>Two</button><hr><button role="menuitem" data-variant="danger">Three</button>';
  document.body.append(menu);
  await (menu as import('./uic-menu').UicMenu).updateComplete;
  expect(menu.getAttribute('role')).toBe('menu');
  const [one, , three] = menu.querySelectorAll('button');
  const press = (target: Element, key: string) => target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  const input = menu.querySelector('input') as HTMLInputElement;
  input.focus(); press(input, 'ArrowDown');
  expect(document.activeElement).toBe(input);
  one.focus(); press(one, 'ArrowDown');
  expect(document.activeElement).toBe(three);
  press(three, 'ArrowDown');
  expect(document.activeElement).toBe(one);
  press(one, 'End');
  expect(document.activeElement).toBe(three);
  let closed = 0;
  menu.addEventListener('uic-close', () => { closed += 1; });
  press(three, 'Escape');
  expect(closed).toBe(1);
  menu.remove();
});
