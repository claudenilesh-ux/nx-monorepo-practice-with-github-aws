'use client';

import { useEffect, useRef, useState, type DetailedHTMLProps, type HTMLAttributes } from 'react';
import { ProjectsApiError, type Collaborator, type CollaboratorRole, type ProjectsApi } from './projects-api';
import { Select, type UicChange } from '../ui-v2/uic';
import './share-dialog.css';

const Modal = 'uic-modal' as React.ElementType<DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & { heading: string; open: boolean; busy?: boolean; 'onuic-close'?: () => void }>;
const Button = 'uic-button' as React.ElementType<DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & { disabled?: boolean; slot?: string; variant?: 'primary' | 'secondary' | 'destructive'; 'full-width'?: boolean }>;
const Icon = 'uic-icon' as React.ElementType<DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & { name: string }>;
const Avatar = 'uic-avatar' as React.ElementType<DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & { label: string }>;
type ShareApi = Pick<ProjectsApi, 'collaborators' | 'grant' | 'changeRole' | 'revoke'>;

/** canvas: the V2.03C canvas route, where members see the one canvas and each member's chat is private. */
export default function ShareDialog({ projectId, projectName, api, onClose, onUnauthorized, onAccessLost, suspended = false, canvas = false }: { projectId: string; projectName: string; api: ShareApi; onClose: () => void; onUnauthorized: () => void; onAccessLost: () => void; suspended?: boolean; canvas?: boolean }) {
  const [members, setMembers] = useState<Collaborator[]>([]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<CollaboratorRole>('VIEWER');
  const [pending, setPending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [copyMessage, setCopyMessage] = useState('');
  const [removing, setRemoving] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  const busy = useRef(false);
  const suspendedRef = useRef(suspended); suspendedRef.current = suspended;
  // U5 F9: a revalidation while the tab is hidden does not show the "Checking access…" lock; the last state seen stays until
  // the tab is visible again. Actions still check the real state (suspendedRef).
  const [locked, setLocked] = useState(suspended);
  useEffect(() => {
    const sync = () => { if (!suspended || document.visibilityState !== 'hidden') setLocked(suspended); };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, [suspended]);
  const callbacks = useRef({ onUnauthorized, onAccessLost });
  callbacks.current = { onUnauthorized, onAccessLost };
  const fail = (cause: unknown) => {
    if (cause instanceof ProjectsApiError && cause.code === 'UNAUTHORIZED') callbacks.current.onUnauthorized();
    else if (cause instanceof ProjectsApiError && (cause.code === 'FORBIDDEN' || cause.code === 'PROJECT_NOT_FOUND')) callbacks.current.onAccessLost();
    else if (cause instanceof ProjectsApiError && cause.code === 'RECIPIENT_UNAVAILABLE') setError('No eligible account found. The recipient must register with a verified primary email.');
    else if (cause instanceof ProjectsApiError && cause.code === 'MEMBERSHIP_CONFLICT') setError('Access already exists.');
    else if (cause instanceof ProjectsApiError && cause.code === 'LOOKUP_RATE_LIMITED') setError('Too many lookup attempts. Please wait a minute and try again.');
    else if (cause instanceof ProjectsApiError && cause.code === 'RATE_LIMIT_UNAVAILABLE') setError('Sharing is temporarily unavailable. Please wait a minute and try again.');
    else setError('Unable to load or update access. Retry to refresh the list.');
  };
  const refresh = async (signal: AbortSignal) => {
    setLoading(true);
    try { const result = await api.collaborators(projectId, signal); if (!signal.aborted) setMembers(result); }
    catch (cause) { if (!signal.aborted) fail(cause); }
    finally { if (!signal.aborted) setLoading(false); }
  };
  useEffect(() => {
    const current = new AbortController(); controller.current = current;
    void refresh(current.signal);
    return () => { current.abort(); controller.current = null; };
    // Dialog instances are keyed to the active identity and project.
  }, [projectId]);
  const run = async (action: (signal: AbortSignal) => Promise<unknown>) => {
    const signal = controller.current?.signal;
    if (!signal || signal.aborted || busy.current || suspendedRef.current) return;
    busy.current = true; setPending(true); setError(''); setMessage('');
    try {
      await action(signal);
      if (signal.aborted) return;
      setEmail(''); setRole('VIEWER'); setRemoving(null); setMessage('Access updated.');
      await refresh(signal);
    } catch (cause) { if (!signal.aborted) fail(cause); }
    finally { if (!signal.aborted) { busy.current = false; setPending(false); } }
  };
  return <Modal className="share-modal" heading={`Share ${projectName}`} open busy={pending} onuic-close={onClose}>
    <div className="share-dialog-content">
    <p className="share-description">Manage who can access this project.</p>
    <div className="share-link"><div><strong>Workspace link</strong><span>For people who already have access.</span></div><button type="button" disabled={locked} onClick={async () => { try { await navigator.clipboard.writeText(new URL(`/p/${encodeURIComponent(projectId)}`, window.location.origin).href); setCopyMessage('Link copied.'); } catch { setCopyMessage('Unable to copy link.'); } }}><Icon name="link" /> Copy link</button></div>
    <p className="share-copy-message" role="status" aria-live="polite">{copyMessage}</p>
    <form onSubmit={event => { event.preventDefault(); if (email.trim()) void run(signal => api.grant(projectId, email.trim(), role, signal)); }}>
      <div className="share-fields"><label className="share-email"><span className="share-sr-only">Email</span><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg><input type="email" placeholder="Enter email address" maxLength={254} required value={email} disabled={pending || locked} onChange={event => setEmail(event.target.value)} /></label>
      <Select className="share-role" label="Role" value={role} disabled={pending || locked} onuic-change={(event: UicChange) => setRole(event.detail.value as CollaboratorRole)}><option value="VIEWER">Viewer</option><option value="EDITOR">Editor</option></Select></div>
      <button className="share-grant" type="submit" disabled={pending || locked}>Grant access</button>
    </form>
    {locked && <p role="status">Checking access…</p>}
    {error && <p role="alert">{error} <button disabled={pending || locked} onClick={() => { setError(''); if (controller.current) void refresh(controller.current.signal); }}>Retry</button></p>}
    {message && <p role="status">{message}</p>}
    <section className="share-people" aria-labelledby="share-people-title"><div className="share-people-heading"><h3 id="share-people-title">People with access</h3>{!loading && !error && <span>{members.length + 1} total</span>}</div>
    <div className="share-person"><span className="share-owner-avatar" aria-hidden="true"><Icon name="user" /></span><span className="share-person-name"><strong>You</strong><span>Project owner</span></span><span className="share-owner">Owner</span></div>
    {loading ? <p role="status">Loading collaborators…</p> : error ? null : members.length ? <ul className="share-members">{members.map(member => <li className="share-person" key={member.id}>
      <Avatar className="share-member-avatar" label={member.email?.charAt(0).toUpperCase() || 'C'} /><span className="share-person-name"><strong>{member.email ?? 'Identity unavailable'}</strong><span>Collaborator</span></span>
      <Select className="share-role" label={`Role for ${member.email ?? 'unavailable identity'}`} disabled={pending || locked} value={member.role} onuic-change={(event: UicChange) => void run(signal => api.changeRole(projectId, member.id, event.detail.value as CollaboratorRole, signal))}><option value="VIEWER">Viewer</option><option value="EDITOR">Editor</option></Select>
      {removing === member.id ? <span className="share-confirm"><span>Remove access?</span><Button variant="destructive" disabled={pending || locked} onClick={() => void run(signal => api.revoke(projectId, member.id, signal))}>Confirm remove</Button><Button variant="secondary" disabled={pending || locked} onClick={() => setRemoving(null)}>Cancel</Button></span> : <button className="share-remove" aria-label={member.email ? `Remove ${member.email}` : 'Remove collaborator'} disabled={pending || locked} onClick={() => setRemoving(member.id)}><Icon name="trash-2" /></button>}
    </li>)}</ul> : <p>No collaborators yet.</p>}</section>
    <div className="share-restricted"><span className="share-restricted-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/></svg></span><span className="share-restricted-text"><strong>Restricted access</strong><span>Only people with access can open this project.</span></span></div>
    <p className="share-notice"><span aria-hidden="true">ⓘ</span><span>{canvas ? 'Members see the canvas; your chat stays private.' : 'Project access is shared. Diagram content is not synchronized yet.'}</span></p>
    </div>
    <Button className="share-done" slot="footer" full-width disabled={pending} onClick={onClose}>Done</Button>
  </Modal>;
}
