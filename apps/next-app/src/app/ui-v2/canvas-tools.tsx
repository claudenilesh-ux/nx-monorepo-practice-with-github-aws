'use client';
import { useEffect, useRef, useState, type DetailedHTMLProps, type HTMLAttributes, type RefObject } from 'react';
import { COMPONENTS, type El } from '@nx-learning/canvas-core';
import type { BoardApi } from '@nx-learning/canvas-web';
import { Select, type UicChange } from './uic';

/**
 * V2.03C-U5 §2.3: the components library and the Connect panel of the one canvas. They act through the Whiteboard's
 * own API (addNode: keyboard placement at the view centre; connect: V1's rule), so placement, the connection rule and
 * undo stay the Whiteboard's. Drag from the library uses V1's drag data (NODE_MIME), handled by the Whiteboard too.
 */
type ElementProps = DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement>;
const Button = 'uic-button' as React.ElementType<ElementProps & { disabled?: boolean; variant?: string }>;
const Icon = 'uic-icon' as React.ElementType<ElementProps & { name: string }>;
const IconButton = 'uic-icon-button' as React.ElementType<ElementProps & { icon: string; label: string }>;
const Library = 'sic-component-library' as React.ElementType<ElementProps & { entries: typeof COMPONENTS }>;

/** V1's refusal, word for word. */
export const REFUSED = 'Choose different nodes without an existing connection.';

/** V1's names: the catalog label, numbered in canvas order when it repeats. */
export function nodeNames(els: readonly El[]): Map<string, string> {
  const nodes = els.filter((e) => e.type === 'node');
  const label = (component?: string) => COMPONENTS.find((c) => c.id === component)?.label ?? component ?? '';
  const count = new Map<string, number>(), seen = new Map<string, number>();
  for (const n of nodes) count.set(label(n.component), (count.get(label(n.component)) ?? 0) + 1);
  return new Map(nodes.map((n) => {
    const l = label(n.component), k = (seen.get(l) ?? 0) + 1;
    seen.set(l, k);
    return [n.id, (count.get(l) ?? 0) > 1 ? `${l} (${k})` : l];
  }));
}

/** V1's rule (canvas-core canConnect), for the panel's live feedback before anything is sent to the board. */
export const connectable = (els: readonly El[], source: string, target: string) =>
  !!source && !!target && source !== target && els.some((e) => e.id === source && e.type === 'node') && els.some((e) => e.id === target && e.type === 'node')
  && !els.some((e) => e.type === 'arrow' && e.start === source && e.end === target);

export function CanvasTools({ board, els }: { board: RefObject<BoardApi | null>; els: readonly El[] }) {
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
  const [source, setSource] = useState('');
  const [target, setTarget] = useState('');
  const [refused, setRefused] = useState(false);
  const connectToggle = useRef<HTMLElement>(null);
  const connectPanel = useRef<HTMLDivElement>(null);
  // U5 F6: the open Connect panel must not cover the selected node
  useEffect(() => { if (connectOpen && connectPanel.current) board.current?.keepClear(connectPanel.current.getBoundingClientRect()); }, [connectOpen, board]);
  const names = nodeNames(els), nodes = els.filter((e) => e.type === 'node');
  const valid = connectable(els, source, target);
  const closeConnect = () => {
    setConnectOpen(false); setSource(''); setTarget(''); setRefused(false);
    connectToggle.current?.shadowRoot?.querySelector<HTMLButtonElement>('button')?.focus();
  };
  const connect = () => { if (board.current?.connect(source, target)) closeConnect(); else setRefused(true); };

  return <>
    <div className="project-canvas-controls canvas-edit-controls v2-canvas-controls" role="group" aria-label="Edit controls">
      <Button variant="secondary" aria-expanded={libraryOpen} onClick={() => setLibraryOpen((open) => !open)}>Components</Button>
      <Button variant="secondary" title="Connect" ref={connectToggle} onClick={() => setConnectOpen(true)}><Icon name="link" aria-hidden="true" /><span className="visually-hidden">Connect</span></Button>
    </div>
    {libraryOpen && <Library className="component-panel" role="complementary" aria-label="Components" entries={COMPONENTS}
      {...{ 'oncomponent-library-close': () => setLibraryOpen(false), 'oncomponent-library-activate': (event: CustomEvent<{ id: string }>) => { setLibraryOpen(false); board.current?.addNode(event.detail.id); } }} />}
    {connectOpen && <div ref={connectPanel} className="connect-panel" role="region" aria-labelledby="connect-panel-title" onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); closeConnect(); } }}>
      <header className="connect-header"><span className="connect-icon"><Icon name="link" aria-hidden="true" /></span><div><h2 id="connect-panel-title">Connect nodes</h2><p>Create a directional connection.</p></div><IconButton icon="x" label="Close connect panel" title="Close connect panel" onClick={closeConnect} /></header>
      <div className="connect-field"><span aria-hidden="true">Source node</span><Select className="connect-select" label="Source node" value={source} onuic-change={(event: UicChange) => { setSource(event.detail.value); setRefused(false); }}><option value="">Select source</option>{nodes.map((n) => <option key={n.id} value={n.id}>{names.get(n.id)}</option>)}</Select></div>
      <span className="connect-direction" aria-hidden="true">↓</span>
      <div className="connect-field"><span aria-hidden="true">Target node</span><Select className="connect-select" label="Target node" value={target} onuic-change={(event: UicChange) => { setTarget(event.detail.value); setRefused(false); }}><option value="">Select target</option>{nodes.map((n) => <option key={n.id} value={n.id}>{names.get(n.id)}</option>)}</Select></div>
      {valid && !refused && <p className="connect-summary">{names.get(source)} → {names.get(target)}</p>}
      {((source && target && !valid) || refused) && <p className="connect-error" role="status">{REFUSED}</p>}
      <footer><Button variant="secondary" onClick={closeConnect}>Cancel</Button><Button title="Create connection" disabled={!valid} onClick={connect}>Connect</Button></footer>
    </div>}
  </>;
}
