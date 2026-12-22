import { fireEvent, render, screen } from '@testing-library/react';
import { Learned } from '../src/app/ui-v2/settings-dialog';

jest.mock('@nx-learning/shared-sections', () => ({}));

it('Settings shows what was learned with one button to clear it, and nothing to clear when there is nothing', () => {
  const host = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'st-learning' })), forget = jest.fn();
  const view = render(<Learned lines={['Whiteboard designs', 'Short words']} onForget={forget} />);
  expect(host.textContent).toContain('What I have learned2');
  fireEvent.click(screen.getByRole('button', { name: 'Forget everything learned', hidden: true }));
  expect(forget).toHaveBeenCalledTimes(1);
  view.rerender(<Learned lines={[]} onForget={forget} />);
  expect(host.textContent).toContain('Nothing learned yet.');
  expect(screen.queryByRole('button', { name: 'Forget everything learned', hidden: true })).toBeNull();
});
