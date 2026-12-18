'use client';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type DetailedHTMLProps, type HTMLAttributes, type ReactNode } from 'react';
import { ReactFlow, Background, BackgroundVariant, Handle, NodeChangeset, Position, useNodesState, useEdgesState, type Connection, type Edge, type NodeProps, type ReactFlowInstance } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import '../ui-v2/canvas-shell.css';
import './project-canvas.css';
import { componentCatalog } from './component-catalog';
import { nodeAriaLabel, toFlow, toFlowEdge, type FlowNode, type Snapshot } from './diagram-mapper';
import type { ComponentEntry } from '@nx-learning/shared-sections';

const Button = 'uic-button' as React.ElementType<DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & { disabled?: boolean; variant?: string }>;
const Icon = 'uic-icon' as React.ElementType<DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & { name: ComponentEntry['icon'] }>;
const IconButton = 'uic-icon-button' as React.ElementType<DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & { icon: string; label: string }>;
const Library = 'sic-component-library' as React.ElementType<DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & { entries: readonly ComponentEntry[] }>;
const origin: [number, number] = [0.5, 0.5];
const initial = { x: 0, y: 0, zoom: 1 };
const mime = 'application/x-archloom-component';
function ArchitectureNode({ data }: NodeProps<FlowNode>) {
  const entry = componentCatalog.find(item => item.id === data.componentId);
  return entry ? <div className="architecture-node"><Handle type="target" position={Position.Top} id="in" aria-label="Incoming connection" /><Handle type="source" position={Position.Bottom} id="out" aria-label="Outgoing connection" /><Icon name={entry.icon} aria-hidden="true" /><span>{entry.label}</span></div> : null;
}
const nodeTypes = { architecture: ArchitectureNode };

interface Props {
  editable?: boolean; sidebarOpen?: boolean; copilotOpen?: boolean; blocked?: boolean;
  /** Persisted graph, read once on mount; give the canvas a new key to replace it. Without it the diagram is temporary. */
  snapshot?: Snapshot;
  onGraph?: (nodes: FlowNode[], edges: Edge[]) => void;
  children?: ReactNode;
  /** Presentation only. V2: 24px dot grid, edit controls in their own group. The default is the unchanged V1 canvas. */
  appearance?: 'v2';
}
const noGraph: Snapshot = { nodes: [], edges: [] };

export default function ProjectCanvas({ editable = true, sidebarOpen = false, copilotOpen = false, blocked = false, snapshot, onGraph, children, appearance }: Props) {
  const [start] = useState(() => toFlow(snapshot ?? noGraph));
  const [nodes, setNodes, changes] = useNodesState<FlowNode>(start.nodes);
  const [edges, setEdges, edgeChanges] = useEdgesState<Edge>(start.edges);
  const report = useRef(onGraph); report.current = onGraph;
  // Before paint and before the next click, so Save never sees an older graph than the user does.
  useLayoutEffect(() => { report.current?.(nodes, edges); }, [nodes, edges]);
  const [connectOpen, setConnectOpen] = useState(false);
  const [source, setSource] = useState('');
  const [target, setTarget] = useState('');
  const connectToggle = useRef<HTMLElement>(null);
  const nodesRef = useRef(nodes);
  const edgesRef = useRef(edges);
  const mounted = useRef(true);
  const canEdit = useRef(editable);
  canEdit.current = editable;
  nodesRef.current = nodes;
  edgesRef.current = edges;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const valid = useCallback((connection: Connection | Edge) => {
    const { source, target, sourceHandle, targetHandle } = connection;
    return canEdit.current && !!source && !!target && source !== target && sourceHandle === 'out' && targetHandle === 'in' &&
      nodesRef.current.some(node => node.id === source) && nodesRef.current.some(node => node.id === target) &&
      !edgesRef.current.some(edge => edge.source === source && edge.target === target);
  }, []);
  const commit = useCallback((connection: Connection) => {
    if (!mounted.current || !valid(connection)) return;
    const edge = toFlowEdge(crypto.randomUUID(), connection.source, connection.target);
    edgesRef.current = [...edgesRef.current, edge];
    setEdges(edgesRef.current);
  }, [setEdges, valid]);
  const closeConnect = () => {
    setConnectOpen(false); setSource(''); setTarget('');
    connectToggle.current?.shadowRoot?.querySelector<HTMLButtonElement>('button')?.focus();
  };
  const [view, setView] = useState(initial);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [message, setMessage] = useState('');
  const canvas = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLElement>(null);
  const flow = useRef<ReactFlowInstance<FlowNode> | null>(null);
  const activeDrag = useRef<string | null>(null);
  const draggingNode = useRef(false);
  const placement = useRef(0);
  const pending = useRef<string | null>(null);
  const pendingFocus = useRef<string | null>(null);
  useEffect(() => { if (copilotOpen) { setLibraryOpen(false); setConnectOpen(false); setSource(''); setTarget(''); activeDrag.current = null; pending.current = null; } }, [copilotOpen]);
  useEffect(() => {
    if (!editable) {
      activeDrag.current = null; pending.current = null; pendingFocus.current = null;
      draggingNode.current = false; setLibraryOpen(false); setConnectOpen(false);
      setSource(''); setTarget('');
      // The end of an interrupted drag is ignored while editing is suspended, so finish it here.
      setNodes(previous => previous.some(node => node.dragging) ? previous.map(node => node.dragging ? { ...node, dragging: false } : node) : previous);
    }
  }, [editable, setNodes]);
  const selected = nodes.find(node => node.selected);
  const selectedEdge = edges.find(edge => edge.selected);
  const canConnect = valid({ source, target, sourceHandle: 'out', targetHandle: 'in' });
  const labels = nodes.map(node => componentCatalog.find(entry => entry.id === node.data.componentId)?.label ?? node.data.componentId);
  const labelCounts = new Map<string, number>();
  const labelOrdinals = new Map<string, number>();
  labels.forEach(label => labelCounts.set(label, (labelCounts.get(label) ?? 0) + 1));
  const nodeLabels = new Map(nodes.map((node, index) => {
    const label = labels[index];
    const ordinal = (labelOrdinals.get(label) ?? 0) + 1;
    labelOrdinals.set(label, ordinal);
    return [node.id, (labelCounts.get(label) ?? 0) > 1 ? `${label} (${ordinal})` : label];
  }));
  const closeLibrary = useCallback(() => {
    activeDrag.current = null;
    setLibraryOpen(false);
    toggle.current?.shadowRoot?.querySelector<HTMLButtonElement>('button')?.focus();
  }, []);
  const add = useCallback((id: string, x: number, y: number) => {
    if (!canEdit.current || !mounted.current || !flow.current || !componentCatalog.some(item => item.id === id) || !Number.isFinite(x) || !Number.isFinite(y)) return;
    const position = flow.current.screenToFlowPosition({ x, y });
    if (!Number.isFinite(position.x) || !Number.isFinite(position.y)) return;
    const nodeId = crypto.randomUUID();
    pendingFocus.current = nodeId;
    setEdges(previous => previous.map(edge => ({ ...edge, selected: false })));
    setNodes(previous => [...previous.map(node => ({ ...node, selected: false })), { id: nodeId, type: 'architecture', position, data: { componentId: id }, selected: true, ariaLabel: nodeAriaLabel(id, nodeId) }]);
    setMessage('');
  }, []);
  useEffect(() => {
    if (!pendingFocus.current) return;
    const node = canvas.current?.querySelector<HTMLElement>(`[data-id="${pendingFocus.current}"]`);
    if (node) { node.focus(); pendingFocus.current = null; }
  }, [nodes]);
  useEffect(() => {
    if (libraryOpen || !pending.current) return;
    const id = pending.current;
    pending.current = null;
    const frame = requestAnimationFrame(() => {
      const rect = canvas.current?.getBoundingClientRect();
      if (!rect || rect.width < 80 || rect.height < 80) { setMessage('Not enough visible canvas space to add a component.'); return; }
      const y = rect.top + rect.height / 2;
      let start = -1; let bestStart = -1; let bestWidth = 0;
      for (let x = rect.left; x <= rect.right; x += 4) {
        const target = document.elementFromPoint(x, y);
        if (target && canvas.current?.contains(target)) { if (start < 0) start = x; }
        else if (start >= 0) { if (x - start > bestWidth) { bestStart = start; bestWidth = x - start; } start = -1; }
      }
      if (start >= 0 && rect.right - start > bestWidth) { bestStart = start; bestWidth = rect.right - start; }
      if (bestWidth < 80) { setMessage('Not enough visible canvas space to add a component.'); return; }
      const x = bestStart + bestWidth / 2;
      const offset = (placement.current++ % 5) * 24 * (flow.current?.getViewport().zoom ?? 1);
      const offsetTarget = document.elementFromPoint(x + offset, y + offset);
      const offsetVisible = !!offsetTarget && !!canvas.current?.contains(offsetTarget);
      add(id, offsetVisible ? x + offset : x, offsetVisible ? y + offset : y);
    });
    return () => cancelAnimationFrame(frame);
  }, [libraryOpen, add]);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey || !event.deltaY || draggingNode.current || !flow.current) return;
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      const previous = flow.current.getViewport();
      const zoom = Math.min(2, Math.max(0.25, Math.round((previous.zoom + (event.deltaY < 0 ? 0.1 : -0.1)) * 100) / 100));
      const x = event.clientX - rect.left; const y = event.clientY - rect.top;
      const ratio = zoom / previous.zoom;
      void flow.current.setViewport({ zoom, x: x - (x - previous.x) * ratio, y: y - (y - previous.y) * ratio });
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => element.removeEventListener('wheel', wheel);
  }, []);
  const zoom = (step: number) => {
    if (!flow.current || draggingNode.current || !canvas.current) return;
    const previous = flow.current.getViewport();
    const next = Math.min(2, Math.max(0.25, Math.round((previous.zoom + step) * 100) / 100));
    const { width, height } = canvas.current.getBoundingClientRect();
    const ratio = next / previous.zoom;
    void flow.current.setViewport({ zoom: next, x: width / 2 - (width / 2 - previous.x) * ratio, y: height / 2 - (height / 2 - previous.y) * ratio });
  };
  const remove = () => {
    if (!canEdit.current) return;
    if (selected) {
      nodesRef.current = nodesRef.current.filter(node => node.id !== selected.id);
      edgesRef.current = edgesRef.current.filter(edge => edge.source !== selected.id && edge.target !== selected.id);
      setNodes(nodesRef.current); setEdges(edgesRef.current);
      if (source === selected.id) setSource('');
      if (target === selected.id) setTarget('');
    } else if (selectedEdge) {
      edgesRef.current = edgesRef.current.filter(edge => edge.id !== selectedEdge.id);
      setEdges(edgesRef.current);
    } else return;
    canvas.current?.focus();
  };
  const componentsButton = editable && <Button variant="secondary" ref={toggle} onClick={() => libraryOpen ? closeLibrary() : setLibraryOpen(true)}>Components</Button>;
  const connectButton = editable && <Button variant="secondary" title="Connect" ref={connectToggle} onClick={() => { setSource(selected?.id ?? ''); setConnectOpen(true); }}><Icon name="link" aria-hidden="true" /><span className="visually-hidden">Connect</span></Button>;
  const deleteButton = editable && (selected || selectedEdge) && <Button variant="secondary" title={`Delete selected ${selected ? 'node' : 'connection'}`} onClick={remove}><Icon name="trash-2" aria-hidden="true" /><span className="visually-hidden">Delete selected {selected ? 'node' : 'connection'}</span></Button>;
  return <div className={`project-canvas-wrap${sidebarOpen ? ' sidebar-open' : ''}`} inert={blocked}>
    <div ref={canvas} className="project-canvas" tabIndex={0} role="region" aria-label="Project canvas"
      onKeyDown={event => {
        if (event.target === event.currentTarget && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key) && flow.current && !draggingNode.current) {
          event.preventDefault(); const v = flow.current.getViewport();
          void flow.current.setViewport({ ...v, x: v.x + (event.key === 'ArrowRight' ? 20 : event.key === 'ArrowLeft' ? -20 : 0), y: v.y + (event.key === 'ArrowDown' ? 20 : event.key === 'ArrowUp' ? -20 : 0) });
        }
        const target = event.target as HTMLElement;
        if ((event.key === 'Delete' || event.key === 'Backspace') && !target.closest('input, textarea, select, [contenteditable=true]') && ((selected && target.closest('.react-flow__node')?.getAttribute('data-id') === selected.id) || (selectedEdge && target.closest('.react-flow__edge')?.getAttribute('data-id') === selectedEdge.id))) { event.preventDefault(); remove(); }
        if (canEdit.current && event.key === 'Escape') { setNodes(previous => previous.map(node => ({ ...node, selected: false }))); setEdges(previous => previous.map(edge => ({ ...edge, selected: false }))); }
      }}
      onDragOver={event => { if (canEdit.current && activeDrag.current && event.dataTransfer.types.includes(mime)) { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; } }}
      onDrop={event => { const id = activeDrag.current; activeDrag.current = null; if (!canEdit.current || !id || event.dataTransfer.getData(mime) !== id || !flow.current) return; event.preventDefault(); add(id, event.clientX, event.clientY); }}>
      <ReactFlow<FlowNode> nodes={nodes} edges={edges} onEdgesChange={change => { if (canEdit.current) edgeChanges(change); }} onConnect={commit} isValidConnection={valid} connectOnClick edgesReconnectable={false} autoPanOnConnect={false} onNodeClick={() => { if (canEdit.current) setEdges(previous => previous.map(edge => ({ ...edge, selected: false }))); }} onEdgeClick={() => { if (canEdit.current) setNodes(previous => previous.map(node => ({ ...node, selected: false }))); }} nodeTypes={nodeTypes} nodeOrigin={origin} onNodesChange={change => { changes(canEdit.current ? change : new NodeChangeset<FlowNode>(change.getByType('dimensions'))); }} onInit={instance => { flow.current = instance; }} onMove={(_, viewport) => setView(viewport)} minZoom={0.25} maxZoom={2} defaultViewport={initial} nodesDraggable={editable} nodesConnectable={editable} elementsSelectable={editable} multiSelectionKeyCode={null} selectionKeyCode={null} deleteKeyCode={null} autoPanOnNodeDrag={false} autoPanOnNodeFocus={false} zoomOnScroll={false} zoomOnPinch={false} zoomOnDoubleClick={false} panOnScroll={false} onNodeDragStart={() => { if (canEdit.current) draggingNode.current = true; }} onNodeDragStop={() => { draggingNode.current = false; }}>
        {appearance === 'v2'
          ? <Background variant={BackgroundVariant.Dots} gap={24} size={1.7} color="var(--canvas-dot)" />
          : <Background variant={BackgroundVariant.Lines} gap={40} color="color-mix(in srgb, var(--border-default) 50%, transparent)" />}
      </ReactFlow>
    </div>
    {!snapshot && <div className="diagram-notice">Temporary diagram — not saved or shared. Leaving or refreshing discards changes.</div>}
    {children}
    {appearance === 'v2'
      ? editable && <div className="project-canvas-controls canvas-edit-controls" role="group" aria-label="Edit controls">{componentsButton}{connectButton}{deleteButton}</div>
      : editable && <div className="component-toggle">{componentsButton}</div>}
    {editable && libraryOpen && <Library className="component-panel" role="complementary" aria-label="Components" entries={componentCatalog}
      {...{ 'oncomponent-library-close': closeLibrary, 'oncomponent-library-activate': (event: CustomEvent<{ id: string }>) => { if (!canEdit.current) return; pending.current = event.detail.id; closeLibrary(); }, 'oncomponent-library-drag-start': (event: CustomEvent<{ id: string }>) => { if (canEdit.current) activeDrag.current = event.detail.id; }, 'oncomponent-library-drag-end': () => { activeDrag.current = null; } }} />}
    <div className="project-canvas-controls" aria-label="Canvas controls">
      {appearance !== 'v2' && <>{connectButton}{deleteButton}</>}
      <Button variant="secondary" title="Zoom out" disabled={view.zoom <= 0.25} onClick={() => zoom(-0.1)}><Icon name="minus" aria-hidden="true" /><span className="visually-hidden">Zoom out</span></Button><span aria-live="polite">{Math.round(view.zoom * 100)}%</span><Button variant="secondary" title="Zoom in" disabled={view.zoom >= 2} onClick={() => zoom(0.1)}><Icon name="plus" aria-hidden="true" /><span className="visually-hidden">Zoom in</span></Button><Button variant="secondary" title="Reset" onClick={() => { if (!draggingNode.current) void flow.current?.setViewport(initial); }}>Reset</Button>
    </div>
    {editable && connectOpen && <div className="connect-panel" role="region" aria-labelledby="connect-panel-title" onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); closeConnect(); } }}>
      <header className="connect-header"><span className="connect-icon"><Icon name="link" aria-hidden="true" /></span><div><h2 id="connect-panel-title">Connect nodes</h2><p>Create a directional connection.</p></div><IconButton icon="x" label="Close connect panel" title="Close connect panel" onClick={closeConnect} /></header>
      <label>Source node <span className="connect-select"><select value={source} onChange={event => setSource(event.target.value)}><option value="">Select source</option>{nodes.map(node => <option key={node.id} value={node.id}>{nodeLabels.get(node.id)}</option>)}</select><Icon name="chevron-down" aria-hidden="true" /></span></label>
      <span className="connect-direction" aria-hidden="true">↓</span>
      <label>Target node <span className="connect-select"><select value={target} onChange={event => setTarget(event.target.value)}><option value="">Select target</option>{nodes.map(node => <option key={node.id} value={node.id}>{nodeLabels.get(node.id)}</option>)}</select><Icon name="chevron-down" aria-hidden="true" /></span></label>
      {canConnect && <p className="connect-summary">{nodeLabels.get(source)} → {nodeLabels.get(target)}</p>}
      {source && target && !canConnect && <p className="connect-error" role="status">Choose different nodes without an existing connection.</p>}
      <footer><Button variant="secondary" onClick={closeConnect}>Cancel</Button><Button title="Create connection" disabled={!canConnect} onClick={() => { commit({ source, target, sourceHandle: 'out', targetHandle: 'in' }); closeConnect(); }}>Connect</Button></footer>
    </div>}
    {message && <div role="status" className="diagram-message">{message}</div>}
  </div>;
}
