"use client";
// V3.01 LI-9 on the web (UI-23 mock 23c): Appearance, Motion and Personal in one dialog, opened from the rail. Built on
// the shared uic-modal and uic-segmented. Haptic feedback is a phone setting (spec 03) and is not shown on the web.
import type { DetailedHTMLProps, HTMLAttributes } from 'react';
import type { MotionPref } from '@nx-learning/canvas-core';
import { setPrefs, usePrefs } from './personal';
import { useV2Theme } from './theme';
import { Segmented } from './uic';
import './settings-dialog.css';

const Modal = 'uic-modal' as React.ElementType<DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & { heading: string; open: boolean; 'onuic-close'?: () => void }>;
const MOTION: [MotionPref, string][] = [['full', 'Full'], ['calm', 'Calm'], ['minimal', 'Minimal']];

function Toggle({ id, label, hint, checked, onChange }: { id: string; label: string; hint: string; checked: boolean; onChange: (on: boolean) => void }) {
  return <label className="st-row" htmlFor={id}>
    <span className="st-row-text"><span className="st-row-title">{label}</span><span id={`${id}-hint`} className="st-row-hint">{hint}</span></span>
    <input id={id} type="checkbox" role="switch" className="st-switch" aria-describedby={`${id}-hint`} checked={checked} onChange={(e) => onChange(e.target.checked)} />
  </label>;
}

export default function SettingsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { theme, set } = useV2Theme();
  const prefs = usePrefs();
  return <Modal className="st-modal" heading="Settings" open={open} onuic-close={onClose}>
    <h3 className="st-label" id="st-appearance">Appearance</h3>
    <Segmented className="st-seg" aria-labelledby="st-appearance">
      {(['light', 'dark'] as const).map((t) => <button key={t} type="button" aria-pressed={theme === t} onClick={(e) => set(t, e.currentTarget)}>{t === 'light' ? 'Light' : 'Dark'}</button>)}
    </Segmented>
    <h3 className="st-label" id="st-motion">Motion</h3>
    <Segmented className="st-seg" aria-labelledby="st-motion" aria-describedby="st-motion-hint">
      {MOTION.map(([value, name]) => <button key={value} type="button" aria-pressed={prefs.motion === value} onClick={() => void setPrefs({ motion: value })}>{name}</button>)}
    </Segmented>
    <p id="st-motion-hint" className="st-hint">Follows your device&apos;s Reduce Motion setting. Calm slows the background drift and keeps feedback.</p>
    <div className="st-group glass">
      <Toggle id="st-background" label="Animated background" hint="The moving smoke on sign-in and Home. Off shows a still picture." checked={prefs.animatedBackground} onChange={(on) => void setPrefs({ animatedBackground: on })} />
    </div>
    <h3 className="st-label">Personal</h3>
    <div className="st-group glass">
      <Toggle id="st-greet" label="Greet me by name" hint="Uses the first name on your account." checked={prefs.greetByName} onChange={(on) => void setPrefs({ greetByName: on })} />
      <Toggle id="st-resume" label="Continue where I left off" hint="From your own projects in this browser." checked={prefs.resume} onChange={(on) => void setPrefs({ resume: on })} />
    </div>
  </Modal>;
}
