"use client";
import { cleanPart, DEMO_SAMPLES, type AnswerPart } from '@nx-learning/canvas-core';
import { Parts, SYSTEM_FONTS, TutorFrame, TutorStyles } from '@nx-learning/canvas-web';
import { useV2Theme } from '../../theme';

/** AC.03 stage 1 (UI-26): the hand-written example demos as chat answers, through the same check and card as a real answer. No API call, no AI. */
const answer = (say: string, demo: unknown) => [cleanPart({ p: say }), cleanPart({ demo })].filter((p): p is AnswerPart => !!p);

export default function Demos() {
  const { theme, toggle } = useV2Theme();
  return <main style={{ position: 'relative', maxWidth: 760, margin: '0 auto', padding: '20px 16px 48px' }}>
    <TutorStyles />
    <TutorFrame fonts={SYSTEM_FONTS}><div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 20, width: '100%' }}>
      <button type="button" style={{ justifySelf: 'end' }} onClick={toggle}>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</button>
      {DEMO_SAMPLES.map((s) => <article key={s.key} id={s.key} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12 }}>
        <div className="tutor-msg from-user" style={{ justifySelf: 'end' }}><p>{s.q}</p></div>
        <Parts parts={answer(s.say, s.demo)} />
      </article>)}
    </div></TutorFrame>
  </main>;
}
