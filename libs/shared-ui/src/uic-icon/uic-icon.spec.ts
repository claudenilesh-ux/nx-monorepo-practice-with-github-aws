/** @jest-environment jsdom */
import './uic-icon';

it('renders a Lucide SVG inside its shadow root', async () => {
  const icon = document.createElement('uic-icon');
  icon.name = 'plus';
  document.body.append(icon);
  await icon.updateComplete;
  expect(icon.shadowRoot?.querySelector('svg path, svg line')).not.toBeNull();
  icon.name = 'minus';
  await icon.updateComplete;
  expect(icon.shadowRoot?.querySelector('svg path, svg line')).not.toBeNull();
  icon.remove();
});

it('renders every V2 icon name as an SVG', async () => {
  const names = ['mouse-pointer-2', 'hand', 'rectangle-horizontal', 'square', 'circle', 'ellipse', 'diamond', 'slash',
    'arrow-up-right', 'pen', 'highlighter', 'type', 'eraser', 'undo-2', 'redo-2', 'image', 'sun', 'moon'] as const;
  for (const name of names) {
    const icon = document.createElement('uic-icon');
    icon.name = name;
    document.body.append(icon);
    await icon.updateComplete;
    expect(icon.shadowRoot?.querySelector('svg')?.childElementCount).toBeGreaterThan(0);
    icon.remove();
  }
});
