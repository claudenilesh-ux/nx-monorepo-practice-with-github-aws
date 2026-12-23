"use client";
// V3.01 LI-9 on the web (UI-23 mock 23c): Appearance and Personal in one dialog, opened from the rail. Built on
// the shared uic-modal and uic-segmented. Haptic feedback is a phone setting (spec 03) and is not shown on the web.
import { useEffect, useState, type DetailedHTMLProps, type HTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { setPrefs, usePrefs } from './personal';
import { useV2Theme } from './theme';
import { Segmented } from './uic';
import './settings-dialog.css';

const Modal = 'uic-modal' as React.ElementType<DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & { heading: string; open: boolean; 'onuic-close'?: () => void }>;

function Toggle({ id, label, hint, checked, onChange }: { id: string; label: string; hint: string; checked: boolean; onChange: (on: boolean) => void }) {
  return <label className="st-row" htmlFor={id}>
    <span className="st-row-text"><span className="st-row-title">{label}</span><span id={`${id}-hint`} className="st-row-hint">{hint}</span></span>
    <input id={id} type="checkbox" role="switch" className="st-switch" aria-describedby={`${id}-hint`} checked={checked} onChange={(e) => onChange(e.target.checked)} />
  </label>;
}

/** What the app has learned in this browser, and a way to clear it: the same list and button as the iPhone's Settings. */
export function Learned({ lines, onForget }: { lines: string[]; onForget: () => void }) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => setHost(document.getElementById('st-learning')), []);
  return host && createPortal(<>
    <h3 className="st-label">Learning</h3>
    <div className="st-group glass">{lines.length ? <details className="st-learned">
      <summary className="st-row"><span className="st-row-text"><span className="st-row-title">What I have learned</span></span><span className="st-row-hint">{lines.length}</span></summary>
      <ul>{lines.map((line) => <li key={line}>{line}</li>)}</ul>
      <button type="button" className="st-forget" aria-label="Forget everything learned" onClick={onForget}>Forget all</button>
    </details> : <p className="st-row st-row-hint" role="status">Nothing learned yet.</p>}</div>
  </>, host);
}

export default function SettingsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { theme, set } = useV2Theme();
  const prefs = usePrefs();
  return <Modal className="st-modal" heading="Settings" open={open} onuic-close={onClose}>
    <h3 className="st-label" id="st-appearance">Appearance</h3>
    <Segmented className="st-seg" aria-labelledby="st-appearance">
      {(['light', 'dark'] as const).map((t) => <button key={t} type="button" aria-pressed={theme === t} onClick={(e) => set(t, e.currentTarget)}>{t === 'light' ? 'Light' : 'Dark'}</button>)}
    </Segmented>
    <div id="st-learning" />{/* the open project's session fills this (Learned) */}
    <h3 className="st-label">Personal</h3>
    <div className="st-group glass">
      <Toggle id="st-greet" label="Greet me by name" hint="Uses the first name on your account." checked={prefs.greetByName} onChange={(on) => void setPrefs({ greetByName: on })} />
      <Toggle id="st-resume" label="Continue where I left off" hint="From your own projects in this browser." checked={prefs.resume} onChange={(on) => void setPrefs({ resume: on })} />
    </div>
    <div id="st-developer" className="st-group glass st-developer" /> {/* the open project's development switches (Rehearse) */}
  </Modal>;
}
