"use client";
import { useEffect, useState, type FunctionComponent, type ReactNode } from 'react';
import { DrawingToolbar } from '../drawing-toolbar';
import { useV2Theme } from '../theme';

/** Real shared components with fixtures only: no API calls and no project data. */
const el = (tag: string) => tag as unknown as FunctionComponent<Record<string, unknown>>;
const Button = el('uic-button');
const IconButton = el('uic-icon-button');
const Icon = el('uic-icon');
const Input = el('uic-input');
const Textarea = el('uic-textarea');
const Tabs = el('uic-tabs');
const Modal = el('uic-modal');
const Card = el('uic-card');
const ListItem = el('uic-list-item');
const EmptyState = el('uic-empty-state');
const Sidebar = el('sic-sidebar');

const SWATCHES = [
  ['color.app', '--bg-base'], ['color.surface', '--bg-surface'], ['color.canvas', '--canvas-bg'], ['color.canvas.dot', '--canvas-dot'],
  ['color.selected', '--bg-hover'], ['color.primary', '--accent-primary'], ['color.text.primary', '--text-primary'],
  ['color.text.secondary', '--text-muted'], ['color.learning', '--learning'], ['color.danger', '--state-error'],
  ['color.control.border', '--control-border'], ['divider', '--border-default'],
];
const TABS = [{ id: 'mine', label: 'My Projects' }, { id: 'shared', label: 'Shared with me' }];
const PROJECTS = [
  { id: 'a', name: 'Synthetic checkout flow', slug: 'a', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
  { id: 'b', name: 'A synthetic project with a very long name that has to wrap', slug: 'b', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="v2-section" aria-label={title}><h2>{title}</h2>{children}</section>;
}
function Demo({ title, children }: { title: string; children: ReactNode }) {
  return <section className="v2-section v2-demo" aria-label={`Demo only: ${title}`}><p className="v2-demo-label">DEMO ONLY · not functional · not in the live workspace</p><h3>{title}</h3><div className="v2-row">{children}</div></section>;
}

export default function Gallery() {
  const { theme, toggle } = useV2Theme();
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState('mine');
  const [pressed, setPressed] = useState(true);
  const [dialog, setDialog] = useState(false);
  useEffect(() => { void import('@nx-learning/shared-sections').then(() => setReady(true)); }, []);
  if (!ready) return <p className="v2-gallery" role="status">Loading components…</p>;
  const close = () => setDialog(false);
  return <main className="v2-gallery">
    <header className="v2-row v2-gallery-head">
      <div><p className="v2-wordmark">ARCH<b>LOOM</b></p><h1>Design system gallery</h1></div>
      <IconButton icon={theme === 'dark' ? 'moon' : 'sun'} label="Dark theme" title="Dark theme" pressed={String(theme === 'dark')} onClick={toggle} />
    </header>
    <div className="v2-grid">
      <Section title="Semantic colors">
        <ul className="v2-swatches">{SWATCHES.map(([role, token]) => <li key={role}><span style={{ background: `var(${token})` }} />{role}<code>{token}</code></li>)}</ul>
      </Section>
      <Section title="Typography">
        <p className="v2-heading">Learn at your own pace.</p>
        <p>Application text 14/21 in Plus Jakarta Sans. <strong>Bold 700.</strong></p>
        <p className="v2-support">Supporting text 12/18.</p>
        <p className="v2-hand-title">Draw ideas, not just boxes.</p>
        <p className="v2-hand">Excalifont notes 24/32</p>
      </Section>
      <Section title="Buttons">
        <div className="v2-row">
          <Button variant="primary"><Icon name="plus" size="sm" /> New Project</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="destructive">Delete project</Button>
          <Button variant="primary" disabled>Disabled</Button>
        </div>
        <div className="v2-row">
          <IconButton icon="share-2" label="Share" title="Share" />
          <IconButton icon="pen" label="Selected example" title="Selected example" pressed={String(pressed)} onClick={() => setPressed(!pressed)} />
          <IconButton icon="save" label="Disabled example" disabled />
        </div>
      </Section>
      <Section title="Form controls">
        <Input label="Project name" placeholder="e.g. Checkout flow" />
        <Input label="With error" value="!" error="Use at least two characters." />
        <Input label="Disabled" value="Read only" disabled />
        <Textarea label="Notes" placeholder="Write notes" />
        <label className="v2-field">Role<select defaultValue="viewer"><option value="viewer">Viewer</option><option value="editor">Editor</option></select></label>
      </Section>
      <Section title="Navigation and lists">
        <Tabs items={TABS} value={tab} onuic-change={(event: CustomEvent<{ value: string }>) => setTab(event.detail.value)} />
        <Card><ListItem label="Selected item" selected hideActions /><ListItem label="Item with actions" /></Card>
        <div className="v2-sidebar-frame"><Sidebar isOpen activeTab="mine" projects={PROJECTS} selectedId="a" /></div>
      </Section>
      <Section title="Dialog, empty and error states">
        <div className="v2-row"><Button variant="secondary" onClick={() => setDialog(true)}>Open dialog</Button></div>
        <EmptyState heading="Nothing here yet" description="Create a project to get started." />
        <p className="v2-error" role="alert">Recoverable error. Try again.</p>
        <p className="v2-support" role="status">Saving…</p>
      </Section>
    </div>
    <h2>Not available yet</h2>
    <div className="v2-grid">
      <Demo title="Board search, recents and pages"><input aria-label="Search boards" placeholder="Search boards" disabled /><button type="button" disabled>RAG architecture</button><button type="button" disabled>Page 1</button><button type="button" disabled>Add page</button></Demo>
      <Demo title="Lesson outline, Studio and feedback"><ol><li>The problem</li><li>Event streaming</li><li>Check understanding</li></ol><button type="button" disabled>Studio</button><button type="button" disabled>Feedback</button></Demo>
      <Demo title="Lesson content and tutor composer (Spec 03)"><textarea aria-label="Question for the tutor" defaultValue="Explain Kafka with a real-world example." disabled /><button type="button" disabled>Quiz me</button><button type="button" disabled>Send</button></Demo>
      <Demo title="Drawing properties (Spec 02)">
        <fieldset className="v2-props" disabled><legend>Pen properties</legend>
          <div className="v2-row" role="group" aria-label="Stroke color">{['#242424', '#2463eb', '#fc575b', '#16a34a'].map(color => <button key={color} type="button" className="v2-swatch" style={{ background: color }} aria-label={`Color ${color}`} />)}</div>
          <div className="v2-row" role="group" aria-label="Thickness">{[1, 3, 6].map(size => <button key={size} type="button" aria-pressed={size === 3}>{size}px</button>)}</div>
          <label className="v2-field">Fill<select><option>None</option></select></label>
          <label className="v2-field">Opacity<input type="range" defaultValue={100} /></label>
          <label className="v2-field">Text size<input type="number" defaultValue={24} /></label>
        </fieldset>
      </Demo>
    </div>
    <Demo title="Drawing toolbar (Spec 02)"><DrawingToolbar selected="pen" disabled /></Demo>
    <Modal heading="Delete project?" open={dialog} onuic-close={close}>
      <p slot="description">A synthetic confirmation. Nothing is deleted.</p>
      <Button slot="footer" variant="secondary" onClick={close}>Cancel</Button>
      <Button slot="footer" variant="destructive" onClick={close}>Delete project</Button>
    </Modal>
  </main>;
}
