import { fireEvent, render, screen } from '@testing-library/react';
import PersonalHome, { projectNameFor } from '../src/app/ui-v2/personal-home';

jest.mock('@nx-learning/canvas-web', () => ({ coverUrl: () => '', recordVoice: jest.fn() }));

const home = (onAsk = jest.fn()) => {
  render(<PersonalHome userId="u1" projects={[]} status="loaded" asking={false} onOpen={jest.fn()} onAsk={onAsk} onCreate={jest.fn()} onRetry={jest.fn()} />);
  return onAsk;
};

it('Home Ask bar: a picked document alone can be sent, and it goes with the question', () => {
  const onAsk = home();
  const send = screen.getByLabelText('Send') as HTMLButtonElement;
  expect(send.disabled).toBe(true);
  const doc = new File(['notes'], 'notes.md', { type: 'text/markdown' });
  fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [doc] } });
  expect(screen.getByText('notes.md')).toBeTruthy();
  expect(send.disabled).toBe(false);
  fireEvent.change(screen.getByLabelText('Ask anything'), { target: { value: 'Summarise this' } });
  fireEvent.click(send);
  expect(onAsk).toHaveBeenCalledWith('Summarise this', { file: doc });
});

it('Home Ask bar: the attachment can be removed, and a plain question sends no file', () => {
  const onAsk = home();
  fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [new File(['x'], 'a.txt', { type: 'text/plain' })] } });
  fireEvent.click(screen.getByLabelText('Remove attachment'));
  fireEvent.change(screen.getByLabelText('Ask anything'), { target: { value: 'Hi' } });
  fireEvent.click(screen.getByLabelText('Send'));
  expect(onAsk).toHaveBeenCalledWith('Hi', undefined);
  expect(screen.getByLabelText('Speak')).toBeTruthy();
});

it('Home Ask bar: pasted code keeps its lines, Enter sends it, and the project is named after the words', () => {
  const onAsk = home(), box = screen.getByLabelText('Ask anything');
  const code = 'function f(a) {\n  // twice\n  return a * 2;\n}\nVisualize this simply';
  fireEvent.change(box, { target: { value: code } });
  fireEvent.keyDown(box, { key: 'Enter', shiftKey: true });
  expect(onAsk).not.toHaveBeenCalled();
  fireEvent.keyDown(box, { key: 'Enter' });
  expect(onAsk).toHaveBeenCalledWith(code, undefined);
  expect(projectNameFor(code, () => false)).toBe('Visualize this simply');
});
