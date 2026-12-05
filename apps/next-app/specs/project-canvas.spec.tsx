import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ProjectCanvas from '../src/app/editor/project-canvas';

jest.mock('@xyflow/react', () => {
  const React = require('react');
  return {
    Background: (props: { variant: string; gap: number }) => <i data-testid="grid" data-variant={props.variant} data-gap={props.gap} />,
    Handle: () => null, Position: { Top: 'top', Bottom: 'bottom' }, MarkerType: { ArrowClosed: 'arrowclosed' },
    useEdgesState: (initial: unknown[]) => { const [edges, setEdges] = React.useState(initial); return [edges, setEdges, () => undefined]; },
    BackgroundVariant: { Dots: 'dots', Lines: 'lines' },
    useNodesState: (initial: unknown[]) => { const [nodes, setNodes] = React.useState(initial); return [nodes, setNodes, () => undefined]; },
    ReactFlow: (props: { children?: import('react').ReactNode; nodes: { id: string; data: { componentId: string } }[]; edges: { id: string; source: string; target: string }[]; onConnect: (connection: { source: string; target: string; sourceHandle: string; targetHandle: string }) => void; onInit: (instance: unknown) => void; onMove: (event: null, viewport: { x: number; y: number; zoom: number }) => void }) => {
      const viewport = React.useRef({ x: 0, y: 0, zoom: 1 });
      React.useEffect(() => { props.onInit({ getViewport: () => viewport.current, setViewport: (next: { x: number; y: number; zoom: number }) => { viewport.current = next; props.onMove(null, next); }, screenToFlowPosition: (point: { x: number; y: number }) => point }); }, []);
      return <div data-testid="flow">{props.children}<button onClick={() => { if (props.nodes.length > 1) { const connection = { source: props.nodes[0].id, target: props.nodes[1].id, sourceHandle: 'out', targetHandle: 'in' }; props.onConnect(connection); props.onConnect(connection); } }}>Native connect twice</button>{props.nodes.map((node: { id: string; data: { componentId: string } }) => <div key={node.id} data-id={node.id} className="react-flow__node" tabIndex={0}>{node.data.componentId}</div>)}{props.edges.map(edge => <div key={edge.id} data-testid="edge">{edge.source} → {edge.target}</div>)}</div>;
    },
  };
});

it('disables mutation controls for viewers while retaining zoom and reset', () => {
  render(<ProjectCanvas editable={false} />);
  expect(screen.queryByText('Components')).toBeNull();
  expect(screen.queryByText('Connect')).toBeNull();
  expect(screen.queryByTitle(/Delete selected/)).toBeNull();
  fireEvent.click(screen.getByText('Zoom in'));
  expect(screen.getByText('110%')).toBeTruthy();
  fireEvent.click(screen.getByText('Reset'));
  expect(screen.getByText('100%')).toBeTruthy();
});

it('rejects stale connection callbacks after editing is suspended', () => {
  const { rerender } = render(<ProjectCanvas editable />);
  fireEvent.click(screen.getByText('Components'));
  const library = document.querySelector('sic-component-library');
  for (let i = 0; i < 2; i++) {
    act(() => library?.dispatchEvent(new CustomEvent('component-library-drag-start', { detail: { id: 'aws-ec2' }, bubbles: true })));
    const drop = new MouseEvent('drop', { bubbles: true, clientX: 100, clientY: 100 });
    Object.defineProperty(drop, 'dataTransfer', { value: { getData: () => 'aws-ec2' } });
    fireEvent(screen.getByLabelText('Project canvas'), drop);
  }
  rerender(<ProjectCanvas editable={false} />);
  expect(screen.queryByTitle(/Delete selected/)).toBeNull();
  fireEvent.click(screen.getByText('Native connect twice'));
  expect(screen.queryByTestId('edge')).toBeNull();
});

it('pans by keyboard, clamps zoom and resets', () => {
  render(<ProjectCanvas />);
  const canvas = screen.getByLabelText('Project canvas');
  fireEvent.keyDown(canvas, { key: 'ArrowRight' });
  for (let i = 0; i < 20; i++) fireEvent.click(screen.getByText('Zoom in'));
  expect(screen.getByText('200%')).toBeTruthy();
  expect(screen.getByText('Zoom in').closest('uic-button')?.hasAttribute('disabled')).toBe(true);
  fireEvent.click(screen.getByText('Reset'));
  expect(screen.getByText('100%')).toBeTruthy();
  for (let i = 0; i < 20; i++) fireEvent.click(screen.getByText('Zoom out'));
  expect(screen.getByText('25%')).toBeTruthy();
});

it('preserves the viewport when opening and closing the library', () => {
  render(<ProjectCanvas />);
  fireEvent.click(screen.getByText('Zoom in'));
  fireEvent.click(screen.getByText('Components'));
  const library = document.querySelector('sic-component-library');
  expect(library).toBeTruthy();
  act(() => library?.dispatchEvent(new CustomEvent('component-library-close', { bubbles: true })));
  expect(document.querySelector('sic-component-library')).toBeNull();
  expect(screen.getByText('110%')).toBeTruthy();
});

it('adds independent nodes through authenticated library drag and reset preserves them', async () => {
  render(<ProjectCanvas />);
  fireEvent.click(screen.getByText('Components'));
  const library = document.querySelector('sic-component-library');
  const canvas = screen.getByLabelText('Project canvas');
  const transfer = { types: ['application/x-archloom-component'], getData: () => 'aws-ec2', dropEffect: '' };
  for (let i = 0; i < 2; i++) {
    act(() => library?.dispatchEvent(new CustomEvent('component-library-drag-start', { detail: { id: 'aws-ec2' }, bubbles: true })));
    const drop = new MouseEvent('drop', { bubbles: true, clientX: 100, clientY: 100 });
    Object.defineProperty(drop, 'dataTransfer', { value: transfer });
    fireEvent(canvas, drop);
  }
  await waitFor(() => expect(screen.getAllByText('aws-ec2')).toHaveLength(2));
  fireEvent.click(screen.getByText('Reset'));
  expect(screen.getAllByText('aws-ec2')).toHaveLength(2);
  fireEvent.click(screen.getByText('Delete selected node'));
  expect(screen.getAllByText('aws-ec2')).toHaveLength(1);
});

it('rejects external drops without a matching active library drag', () => {
  render(<ProjectCanvas />);
  const canvas = screen.getByLabelText('Project canvas');
  const drop = new MouseEvent('drop', { bubbles: true, clientX: 100, clientY: 100 });
  Object.defineProperty(drop, 'dataTransfer', { value: { getData: () => 'aws-ec2' } });
  fireEvent(canvas, drop);
  expect(screen.queryByText('aws-ec2')).toBeNull();
});

it('rejects a stale drop after the component library closes during a drag', () => {
  render(<ProjectCanvas />);
  fireEvent.click(screen.getByText('Components'));
  const library = document.querySelector('sic-component-library');
  act(() => library?.dispatchEvent(new CustomEvent('component-library-drag-start', { detail: { id: 'aws-ec2' }, bubbles: true })));
  act(() => library?.dispatchEvent(new CustomEvent('component-library-close', { bubbles: true })));
  const drop = new MouseEvent('drop', { bubbles: true, clientX: 100, clientY: 100 });
  Object.defineProperty(drop, 'dataTransfer', { value: { getData: () => 'aws-ec2' } });
  fireEvent(screen.getByLabelText('Project canvas'), drop);
  expect(screen.queryByText('aws-ec2')).toBeNull();
});

it('offers an accessible connection control', () => {
  render(<ProjectCanvas />);
  expect(screen.getByText('Connect')).toBeTruthy();
});


it('validates directed connections and removes incident edges', () => {
  render(<ProjectCanvas />);
  fireEvent.click(screen.getByText('Components'));
  const library = document.querySelector('sic-component-library');
  const canvas = screen.getByLabelText('Project canvas');
  for (let i = 0; i < 2; i++) {
    act(() => library?.dispatchEvent(new CustomEvent('component-library-drag-start', { detail: { id: 'aws-ec2' }, bubbles: true })));
    const drop = new MouseEvent('drop', { bubbles: true, clientX: 100, clientY: 100 });
    Object.defineProperty(drop, 'dataTransfer', { value: { getData: () => 'aws-ec2' } });
    fireEvent(canvas, drop);
  }
  fireEvent.click(screen.getByText('Connect'));
  const source = screen.getByLabelText('Source node') as HTMLSelectElement;
  const target = screen.getByLabelText('Target node') as HTMLSelectElement;
  const first = source.options[1].value;
  const second = source.options[2].value;
  expect(first).not.toBe(second);
  expect(source.options[1].textContent).toBe('EC2 (1)');
  expect(source.options[2].textContent).toBe('EC2 (2)');
  expect(target.options[1].value).toBe(first);
  expect(target.options[2].value).toBe(second);
  fireEvent.change(source, { target: { value: first } });
  fireEvent.change(target, { target: { value: first } });
  expect(screen.getByTitle('Create connection').hasAttribute('disabled')).toBe(true);
  expect(screen.getByText('Choose different nodes without an existing connection.')).toBeTruthy();
  fireEvent.change(target, { target: { value: second } });
  expect(screen.getByText('EC2 (1) → EC2 (2)')).toBeTruthy();
  fireEvent.click(screen.getByTitle('Create connection'));
  expect(screen.getAllByTestId('edge')).toHaveLength(1);
  fireEvent.click(screen.getByText('Connect'));
  fireEvent.change(screen.getByLabelText('Source node'), { target: { value: first } });
  fireEvent.change(screen.getByLabelText('Target node'), { target: { value: second } });
  expect(screen.getByTitle('Create connection').hasAttribute('disabled')).toBe(true);
  fireEvent.change(screen.getByLabelText('Source node'), { target: { value: second } });
  fireEvent.change(screen.getByLabelText('Target node'), { target: { value: first } });
  fireEvent.click(screen.getByTitle('Create connection'));
  expect(screen.getAllByTestId('edge')).toHaveLength(2);
  fireEvent.click(screen.getByText('Delete selected node'));
  expect(screen.queryByTestId('edge')).toBeNull();
});


it('revalidates rapid native duplicate submissions', () => {
  render(<ProjectCanvas />);
  fireEvent.click(screen.getByText('Components'));
  const library = document.querySelector('sic-component-library');
  for (let i = 0; i < 2; i++) {
    act(() => library?.dispatchEvent(new CustomEvent('component-library-drag-start', { detail: { id: 'aws-ec2' }, bubbles: true })));
    const drop = new MouseEvent('drop', { bubbles: true, clientX: 100, clientY: 100 });
    Object.defineProperty(drop, 'dataTransfer', { value: { getData: () => 'aws-ec2' } });
    fireEvent(screen.getByLabelText('Project canvas'), drop);
  }
  fireEvent.click(screen.getByText('Native connect twice'));
  expect(screen.getAllByTestId('edge')).toHaveLength(1);
});

it('labels the icon-based zoom-in control', () => {
  render(<ProjectCanvas />);
  const control = screen.getByTitle('Zoom in');
  expect(control.querySelector('uic-icon')?.getAttribute('name')).toBe('plus');
  expect(control.textContent).toContain('Zoom in');
});

it('provides a labelled compact connection control', () => {
  render(<ProjectCanvas />);
  const control = screen.getByTitle('Connect');
  expect(control.querySelector('uic-icon')?.getAttribute('name')).toBe('link');
  expect(control.textContent).toContain('Connect');
});


it('offers a labelled panel that closes without creating a connection', () => {
  render(<ProjectCanvas />);
  fireEvent.click(screen.getByText('Connect'));
  expect(screen.getByText('Connect nodes')).toBeTruthy();
  expect(screen.getByLabelText('Source node')).toBeTruthy();
  expect(screen.getByLabelText('Target node')).toBeTruthy();
  fireEvent.click(screen.getByTitle('Close connect panel'));
  expect(screen.queryByText('Connect nodes')).toBeNull();
  expect(screen.queryByTestId('edge')).toBeNull();
});


it('shows a single component name without an instance suffix', () => {
  render(<ProjectCanvas />);
  fireEvent.click(screen.getByText('Components'));
  const library = document.querySelector('sic-component-library');
  act(() => library?.dispatchEvent(new CustomEvent('component-library-drag-start', { detail: { id: 'postgresql' }, bubbles: true })));
  const drop = new MouseEvent('drop', { bubbles: true, clientX: 100, clientY: 100 });
  Object.defineProperty(drop, 'dataTransfer', { value: { getData: () => 'postgresql' } });
  fireEvent(screen.getByLabelText('Project canvas'), drop);
  fireEvent.click(screen.getByText('Connect'));
  const source = screen.getByLabelText('Source node') as HTMLSelectElement;
  expect(source.options[1].textContent).toBe('PostgreSQL');
  expect(source.options[1].value).toBeTruthy();
});

it('hydrates a persisted graph, reports it and replaces the temporary notice', () => {
  const ids = ['00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000003'];
  const snapshot = { nodes: [{ id: ids[0], componentId: 'frontend', position: { x: 1, y: 2 } }, { id: ids[1], componentId: 'aws-s3', position: { x: 3, y: 4 } }], edges: [{ id: ids[2], source: ids[0], target: ids[1], sourceHandle: 'out' as const, targetHandle: 'in' as const }] };
  const onGraph = jest.fn();
  render(<ProjectCanvas editable={false} snapshot={snapshot} onGraph={onGraph}><p>Overlay</p></ProjectCanvas>);
  expect(screen.getByTestId('edge').textContent).toBe(`${ids[0]} → ${ids[1]}`);
  expect(screen.getByText('Overlay')).toBeTruthy();
  expect(screen.queryByText(/Temporary diagram/)).toBeNull();
  expect(onGraph).toHaveBeenLastCalledWith([expect.objectContaining({ id: ids[0] }), expect.objectContaining({ id: ids[1] })], [expect.objectContaining({ id: ids[2] })]);
});

it('keeps the temporary notice without a persisted graph', () => {
  render(<ProjectCanvas />);
  expect(screen.getByText(/Temporary diagram/)).toBeTruthy();
});

it('keeps the V1 canvas unless the V2 appearance is requested', () => {
  const view = render(<ProjectCanvas />);
  const grid = () => [screen.getByTestId('grid').getAttribute('data-variant'), screen.getByTestId('grid').getAttribute('data-gap')];
  const group = (selector: string) => [...view.container.querySelectorAll(`${selector} uic-button`)].map(button => button.getAttribute('title') ?? button.textContent);
  expect(grid()).toEqual(['lines', '40']);
  expect(group('.component-toggle')).toEqual(['Components']);
  expect(group('[aria-label="Canvas controls"]')).toEqual(['Connect', 'Zoom out', 'Zoom in', 'Reset']);
  view.rerender(<ProjectCanvas appearance="v2" />);
  expect(grid()).toEqual(['dots', '24']);
  expect(view.container.querySelector('.component-toggle')).toBeNull();
  expect(group('.canvas-edit-controls')).toEqual(['Components', 'Connect']);
  expect(group('[aria-label="Canvas controls"]')).toEqual(['Zoom out', 'Zoom in', 'Reset']);
  view.rerender(<ProjectCanvas appearance="v2" editable={false} />);
  expect(view.container.querySelector('.canvas-edit-controls')).toBeNull();
});
