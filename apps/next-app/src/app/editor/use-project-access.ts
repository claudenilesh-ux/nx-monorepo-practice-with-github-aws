'use client';
import { useEffect, useRef, useState } from 'react';
import { ProjectsApiError, type AccessibleProject } from './projects-api';

type AccessState = { key: string; status: 'loading' | 'loaded' | 'unavailable' | 'error'; project: AccessibleProject | null };

export function useProjectAccess(identity: string, projectId: string | null, detail: (id: string, signal: AbortSignal) => Promise<AccessibleProject>, onUnauthorized: () => void) {
  const key = identity && projectId ? `${identity}:${projectId}` : '';
  const [state, setState] = useState<AccessState | null>(null);
  const currentKey = useRef(key); currentKey.current = key;
  const callbacks = useRef({ detail, onUnauthorized }); callbacks.current = { detail, onUnauthorized };
  const inFlight = useRef<AbortController | null>(null);
  const refresh = () => {
    if (!key || !projectId || inFlight.current) return;
    const controller = new AbortController(); inFlight.current = controller;
    setState(previous => ({ key, status: 'loading', project: previous?.key === key ? previous.project : null }));
    void callbacks.current.detail(projectId, controller.signal).then(project => {
      if (!controller.signal.aborted && currentKey.current === key) setState({ key, status: 'loaded', project });
    }).catch(error => {
      if (controller.signal.aborted || currentKey.current !== key) return;
      if (error instanceof ProjectsApiError && error.code === 'UNAUTHORIZED') callbacks.current.onUnauthorized();
      setState({ key, status: error instanceof ProjectsApiError && (error.code === 'PROJECT_NOT_FOUND' || error.code === 'VALIDATION_ERROR' || error.code === 'FORBIDDEN') ? 'unavailable' : 'error', project: null });
    }).finally(() => { if (inFlight.current === controller) inFlight.current = null; });
  };
  const refreshRef = useRef(refresh); refreshRef.current = refresh;
  useEffect(() => {
    if (!key) return;
    refreshRef.current();
    const focus = () => refreshRef.current();
    const visibility = () => { if (document.visibilityState === 'visible') refreshRef.current(); };
    window.addEventListener('focus', focus); document.addEventListener('visibilitychange', visibility);
    return () => {
      window.removeEventListener('focus', focus); document.removeEventListener('visibilitychange', visibility);
      inFlight.current?.abort(); inFlight.current = null;
    };
  }, [key]);
  return { status: state?.key === key ? state.status : 'loading', project: state?.key === key ? state.project : null, revalidate: refresh } as const;
}
