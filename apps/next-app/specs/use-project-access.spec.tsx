import { act, renderHook, waitFor } from '@testing-library/react';
import { useProjectAccess } from '../src/app/editor/use-project-access';
import type { AccessibleProject } from '../src/app/editor/projects-api';
import { ProjectsApiError } from '../src/app/editor/projects-api';

it('revalidates on focus, suspends access while pending and updates the role', async () => {
  const project = { id: 'p', name: 'Project', slug: 'project', createdAt: '', updatedAt: '', accessRole: 'EDITOR' as const };
  let resolve!: (value: AccessibleProject) => void;
  const detail = jest.fn().mockResolvedValueOnce(project).mockImplementationOnce(() => new Promise(done => { resolve = done; }));
  const { result } = renderHook(() => useProjectAccess('identity', 'p', detail, () => undefined));
  await waitFor(() => expect(result.current.status).toBe('loaded'));
  act(() => window.dispatchEvent(new Event('focus')));
  expect(result.current.status).toBe('loading');
  act(() => resolve({ ...project, accessRole: 'VIEWER' }));
  await waitFor(() => expect(result.current.project?.accessRole).toBe('VIEWER'));
});

it('treats forbidden access as unavailable and clears project data', async () => {
  const detail = jest.fn().mockRejectedValue(new ProjectsApiError('FORBIDDEN'));
  const { result } = renderHook(() => useProjectAccess('identity', 'p', detail, () => undefined));
  await waitFor(() => expect(result.current.status).toBe('unavailable'));
  expect(result.current.project).toBeNull();
});

it('clears access on revocation and ignores an old identity response', async () => {
  const project: AccessibleProject = { id: 'p', name: 'Project', slug: 'project', createdAt: '', updatedAt: '', accessRole: 'OWNER' };
  let resolveOld!: (value: AccessibleProject) => void;
  const detail = jest.fn().mockImplementationOnce(() => new Promise(done => { resolveOld = done; })).mockResolvedValueOnce(project).mockRejectedValueOnce(new ProjectsApiError('PROJECT_NOT_FOUND'));
  const { result, rerender } = renderHook(({ identity }) => useProjectAccess(identity, 'p', detail, () => undefined), { initialProps: { identity: 'old' } });
  rerender({ identity: 'new' });
  await waitFor(() => expect(result.current.status).toBe('loaded'));
  act(() => resolveOld({ ...project, name: 'Stale' }));
  expect(result.current.project?.name).toBe('Project');
  act(() => window.dispatchEvent(new Event('focus')));
  await waitFor(() => expect(result.current.status).toBe('unavailable'));
  expect(result.current.project).toBeNull();
});
