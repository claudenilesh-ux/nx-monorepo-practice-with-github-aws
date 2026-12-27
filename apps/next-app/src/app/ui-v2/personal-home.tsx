"use client";
// V3.01 LI-5 (spec 04 §2, §5; UI-23 home mocks 20b, 21a, 23a/d): the personal Home at /. Day line and greeting, the
// Continue card from this browser's "last opened" record, up to three subject chips, the project list with procedural
// covers, and the Ask bar. Only data the workspace already has; nothing new is sent anywhere.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { SUBJECTS, codeIn, greeting, relativeDay, roleLabel, subjectCounts, subjectOf, type Resume } from '@nx-learning/canvas-core';
import { coverUrl, recordVoice } from '@nx-learning/canvas-web';
import { tokens } from '@nx-learning/design-tokens';
import { clearResume, readResume, resumeAt, usePrefs } from './personal';
import './personal-home.css';

export type HomeProject = { id: string; name: string; role: 'OWNER' | 'EDITOR' | 'VIEWER'; updatedAt: string };
/** Home shows the latest projects; View all opens the whole list, searchable, in pages. */
const RECENT = 6, PAGE = 10;
const IDEAS = ['How does a CDN work?', 'Explain photosynthesis for kids'];

/** A project name for a question asked on Home (project names allow letters, numbers, spaces and hyphens). */
export function projectNameFor(question: string, taken: (name: string) => boolean): string | null {
  const base = (codeIn(question)?.words || question).replace(/[^A-Za-z0-9 -]+/g, ' ').replace(/ +/g, ' ').trim().slice(0, 60).trim();
  if (!/[A-Za-z0-9]/.test(base)) return null;
  for (let n = 1; n < 50; n++) { const name = n === 1 ? base : `${base.slice(0, 56)} ${n}`; if (!taken(name)) return name; }
  return null;
}

function Cover({ id, title, w, h, story, className }: { id: string; title: string; w: number; h: number; story?: string; className: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => setSrc(coverUrl(id, title, w, h, story)), [id, title, w, h, story]); // drawn in the browser only
  return <span className={className} style={src ? { backgroundImage: `url(${src})` } : undefined} aria-hidden="true" />;
}

const Arrow = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>;
const Plus = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>;
const Mic = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM19 11a7 7 0 0 1-14 0M12 18v3M8 21h8" /></svg>;
const X = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>;
const ACCEPT = 'image/*,application/pdf,.pdf,.txt,.md,text/plain,text/markdown'; // the chat's own attach accepts the same
const Up = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" /></svg>;

export default function PersonalHome({ userId, firstName, projects, status, onOpen, onAsk, onCreate, onRetry, asking }: {
  userId: string; firstName?: string | null; projects: HomeProject[]; status: 'loading' | 'loaded' | 'error';
  /** resume: continue the story at its scene, on the canvas */
  onOpen: (id: string, resume?: boolean) => void; onAsk: (question: string, with_?: { file?: File; clip?: Blob }) => void; onCreate: () => void; onRetry: () => void; asking: boolean;
}) {
  const prefs = usePrefs();
  const [now] = useState(() => new Date());
  const hello = greeting(now, firstName, prefs.greetByName);
  const [resume, setResume] = useState<Resume | null>(null);
  const [question, setQuestion] = useState('');
  useEffect(() => { let live = true; if (prefs.resume) void readResume(userId).then((r) => { if (live) setResume(r); }); else setResume(null); return () => { live = false; }; }, [userId, prefs.resume]);
  // 04 §5: a record whose project is gone or no longer accessible is dropped silently (the list is the access answer)
  const resumable = resume && status === 'loaded' ? projects.find((p) => p.id === resume.projectId) : undefined;
  useEffect(() => { if (resume && status === 'loaded' && !resumable) { void clearResume(userId); setResume(null); } }, [resume, resumable, status, userId]);
  const subjects = useMemo(() => subjectCounts(projects.map((p) => p.name)), [projects]);
  // the Ask bar also takes a picture or document (+) and a voice question (mic: press to record, press again to send);
  // both go to the new project's chat, which reads or hears them with its own paths
  const [file, setFile] = useState<File>();
  const [recording, setRecording] = useState<() => Promise<Blob>>();
  const [note, setNote] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  const ask = (event: FormEvent) => { event.preventDefault(); const q = question.trim(); if ((q || file) && !asking) onAsk(q, file ? { file } : undefined); };
  const mic = async () => {
    if (recording) { setRecording(undefined); setNote(''); onAsk(question.trim(), { clip: await recording() }); return; }
    try { const stop = await recordVoice(); setRecording(() => stop); setNote('Recording… press the mic again to send.'); }
    catch { setNote('The microphone is not available. Allow it in the browser, or type instead.'); }
  };
  const empty = status === 'loaded' && !projects.length;
  const many = projects.length > RECENT + 2; // one or two more rows are not worth a button
  const [all, setAll] = useState(false), [find, setFind] = useState(''), [page, setPage] = useState(0);
  const words = find.trim().toLowerCase();
  const found = useMemo(() => (many && all && words ? projects.filter((p) => p.name.toLowerCase().includes(words)) : projects), [projects, many, all, words]);
  const pages = Math.max(1, Math.ceil(found.length / PAGE)), at = Math.min(page, pages - 1); // a deleted project can shorten the list under the open page
  const rows = !many ? projects : all ? found.slice(at * PAGE, (at + 1) * PAGE) : found.slice(0, RECENT);
  const head = useRef<HTMLDivElement>(null);
  const turn = (to: number) => { if (to < 0 || to >= pages) return; setPage(to); head.current?.scrollIntoView?.({ block: 'nearest' }); };

  return <section className={`ph${empty ? ' is-empty' : ''}`} aria-labelledby="ph-greeting">
    <div className="ph-main">
      <header className="ph-hello">
        <p className="ph-day">{hello.day}</p>
        <h1 id="ph-greeting" className="ph-greeting">{hello.lead}{hello.name && <> <b>{hello.name}</b></>}</h1>
      </header>
      {resumable && resume && <article className="ph-continue">
        <Cover id={resume.projectId} title={resumable.name} story={resume.story} w={560} h={220} className="ph-continue-cover" />
        <div className="ph-continue-scrim" style={{ '--subject-deep': tokens.subject[subjectOf(resumable.name, resume.story) ?? 'neutral'].deep } as CSSProperties} aria-hidden="true" />
        {resume.scenes > 0 && <span className="ph-tag">Scene {resume.scene + 1} of {resume.scenes}</span>}
        <h2 className="ph-continue-title">{resume.story ?? resumable.name}</h2>
        <button type="button" className="ph-resume" aria-label={`Resume ${resume.story ?? resumable.name}`} onClick={() => { resumeAt(resume.projectId, resume.scene); onOpen(resume.projectId, true); }}>Resume</button>
      </article>}
      {!!subjects.length && <ul className="ph-subjects" aria-label="Your subjects">
        {subjects.map((s) => <li key={s.subject} className="ph-chip glass-small"><Cover id={s.subject} title={s.label} story={SUBJECTS[s.subject].words[0]} w={24} h={24} className="ph-chip-cover" />{s.label} · {s.count}</li>)}
      </ul>}
      {empty && <div className="ph-empty">
        <h2>Your loom is waiting.</h2>
        <p>Ask a question below. Each one starts a project you can turn into a visual story.</p>
        <div className="ph-ideas">{IDEAS.map((idea) => <button key={idea} type="button" className="ph-idea glass-small" disabled={asking} onClick={() => onAsk(idea)}>{idea}</button>)}</div>
        <button type="button" className="ph-link" onClick={onCreate}>Or create an empty project</button>
      </div>}
    </div>
    <div className="ph-side">
      {status === 'error' && <p className="ph-error" role="alert">Unable to load projects. <button type="button" className="ph-link" onClick={onRetry}>Retry</button></p>}
      {status === 'loading' && !projects.length && <>
        <p className="ph-eyebrow" role="status">Loading projects…</p>
        <div className="ph-list glass ph-skeleton" aria-hidden="true">{[0, 1, 2, 3].map((i) => <div key={i} className="ph-row"><i className="ph-thumb" /><span className="ph-row-text"><i /><i /></span></div>)}</div>
      </>}
      {!!projects.length && <>
        <div ref={head} className="ph-list-head"><h2 className="ph-eyebrow">{many && !all ? 'Recent' : 'Projects'}</h2>
          {many && <button type="button" className="ph-link" aria-expanded={all} onClick={() => { setAll(!all); setFind(''); setPage(0); }}>{all ? 'Show recent' : `View all ${projects.length}`}</button>}
          <button type="button" className="ph-link" onClick={onCreate}>New project</button></div>
        {many && all && <>
          <input type="search" className="ph-search glass-small" aria-label="Search projects" placeholder="Search projects" autoFocus autoComplete="off" value={find} onChange={(e) => { setFind(e.target.value); setPage(0); }} />
          <p className={words && !found.length ? 'ph-none' : 'ph-sr'} role="status">{words ? (found.length ? `${found.length} found` : `No project is called “${find.trim()}”.`) : ''}</p>
        </>}
        {!!rows.length && <ul className="ph-list glass">
          {rows.map((p) => <li key={p.id}>
            <button type="button" className="ph-row" onClick={() => onOpen(p.id)}>
              <Cover id={p.id} title={p.name} w={46} h={46} className="ph-thumb" />
              <span className="ph-row-text"><span className="ph-row-title">{p.name}</span><span className="ph-row-meta">{roleLabel(p.role)} · {relativeDay(p.updatedAt, now)}</span></span>
              <Arrow />
            </button>
          </li>)}
        </ul>}
        {many && all && pages > 1 && <nav className="ph-pages" aria-label="Project pages">
          {/* aria-disabled, not disabled: the button keeps keyboard focus on the first and last page */}
          <button type="button" className="ph-link" aria-disabled={at === 0} onClick={() => turn(at - 1)}>Previous</button>
          <span role="status">Page {at + 1} of {pages}</span>
          <button type="button" className="ph-link" aria-disabled={at === pages - 1} onClick={() => turn(at + 1)}>Next</button>
        </nav>}
      </>}
    </div>
    <form className="ph-ask" onSubmit={ask}>
      <label className="ph-sr" htmlFor="ph-question">Ask anything</label>
      {(file || note) && <p className="ph-note" role="status">{file ? <><span>{file.name}</span><button type="button" className="ph-in" aria-label="Remove attachment" onClick={() => setFile(undefined)}><X /></button></> : note}</p>}
      <div className="ph-field glass focus-host">
        <button type="button" className="ph-in" aria-label="Add a picture or a document" title="Add a picture or a document (PDF, TXT, MD)" disabled={asking || !!recording} onClick={() => picker.current?.click()}><Plus /></button>
        <input ref={picker} type="file" accept={ACCEPT} hidden onChange={(e) => { setFile(e.target.files?.[0]); e.target.value = ''; }} />
        {/* a textarea, as in the chat: pasted code keeps its lines */}
        <textarea id="ph-question" className="ph-input" rows={1} placeholder={recording ? 'Listening…' : 'Ask anything…'} autoComplete="off" maxLength={12000} value={question} onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
        <button type="button" className={`ph-in${recording ? ' is-on' : ''}`} aria-label={recording ? 'Stop and send voice' : 'Speak'} aria-pressed={!!recording} title="Speak" disabled={asking} onClick={() => void mic()}><Mic /></button>
      </div>
      <button type="submit" className="ph-send" aria-label="Send" disabled={(!question.trim() && !file) || asking || !!recording}><Up /></button>
    </form>
  </section>;
}
