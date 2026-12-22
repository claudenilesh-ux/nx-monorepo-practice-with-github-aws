import { fireEvent, render, within } from '@testing-library/react';
import { cleanPart, DEMO_SAMPLES, type AnswerPart } from '@nx-learning/canvas-core';
import { Parts } from '@nx-learning/canvas-web';

// AC.03 stage 1 (UI-26): the demo card in a chat answer, on the hand-written examples.
const card = (key: string) => {
  const part = cleanPart({ demo: DEMO_SAMPLES.find((s) => s.key === key)?.demo }) as AnswerPart;
  return render(<Parts parts={[part]} />);
};

it('breaks, recovers and resets', () => {
  const v = card('kafka'), press = (name: string) => fireEvent.click(v.getByRole('button', { name }));
  fireEvent.click(v.getByRole('radio', { name: 'Down' }));
  press('Share the project');
  for (let i = 0; i < 3; i++) press('Next step');
  expect(v.getByRole('status').textContent).toMatch(/waiting to try again/);
  fireEvent.click(v.getByRole('radio', { name: 'Working' }));
  press('Next step');
  expect(v.getByRole('status').textContent).toBe('Delivered after waiting 60 s. The failure caused a delay, not a lost email.');
  expect(within(v.getByRole('list', { name: /newest first/ })).getAllByRole('listitem')[0].textContent).toBe('The provider accepted the email on attempt 2.');
  expect(document.activeElement?.textContent).toBe('Reset'); // the last step's button is gone, the keyboard stays in the card
  press('Reset');
  expect(v.getByRole('status').textContent).toBe('Nothing has happened yet.');
});

it('a slider changes the result, and says its value with its unit', () => {
  const v = card('traffic'), slider = v.getByRole('slider', { name: 'Incoming traffic' });
  fireEvent.change(slider, { target: { value: '1000' } });
  expect(slider.getAttribute('aria-valuetext')).toBe('1,000 / min');
  expect(v.getByRole('meter').getAttribute('aria-valuenow')).toBe('100');
});

it('a diagram alone, a panel alone, and a failed check with only its diagram', () => {
  const diagram = card('diagram');
  expect(diagram.getByRole('group', { name: 'Diagram' }).textContent).toContain('Found one? → Wait for the next check (No)');
  expect(diagram.queryByRole('button')).toBeNull(); diagram.unmount();
  const panel = card('panel');
  expect(panel.queryByRole('group', { name: 'Diagram' })).toBeNull(); expect(panel.getAllByRole('slider')).toHaveLength(3); panel.unmount();
  const broken = card('broken');
  expect(broken.queryByRole('button')).toBeNull(); expect(broken.container.textContent).toContain('did not pass its checks');
});
