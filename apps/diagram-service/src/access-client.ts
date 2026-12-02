// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { AccessRequest, ProjectRole, permits, signDiagramToken } from '../../../libs/diagram-access/src';
import { AccessConfig, assertAccessUrl } from './access-config';

export type AccessOutcome = { outcome: 'ALLOWED'; role: ProjectRole } | { outcome: 'FORBIDDEN' | 'NOT_FOUND' | 'UNAVAILABLE' };

const MAX_BYTES = 1024;

async function readJson(response: Response): Promise<Record<string, unknown>> {
  if (!response.body) throw new Error('Empty response');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    length += part.value.length;
    if (length > MAX_BYTES) { await reader.cancel(); throw new Error('Response too large'); }
    chunks.push(part.value);
  }
  const value: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid response');
  return value as Record<string, unknown>;
}

/**
 * Asks the Project Service on every call: nothing is cached or retried. One deadline covers connect, headers and body.
 * Only an exact, request-bound answer allows or denies; everything else is UNAVAILABLE. Never throws.
 */
export async function resolveDiagramAccess(request: AccessRequest, options: AccessConfig['project'] & { timeoutMs?: number }): Promise<AccessOutcome> {
  try {
    const url = assertAccessUrl(options.url);
    const token = signDiagramToken(request, options.key, options.keyId);
    const response = await fetch(url, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(options.timeoutMs ?? 2000),
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(request),
    });
    if (![200, 403, 404].includes(response.status)) {
      await response.body?.cancel();
      return { outcome: 'UNAVAILABLE' };
    }
    const data = await readJson(response);
    if (response.status === 404) {
      return (data.error as { code?: unknown } | undefined)?.code === 'PROJECT_NOT_FOUND' ? { outcome: 'NOT_FOUND' } : { outcome: 'UNAVAILABLE' };
    }
    const echoed = data.userId === request.userId && data.projectId === request.projectId && data.action === request.action;
    if (echoed && response.status === 403 && Object.keys(data).length === 4 && data.allowed === false) return { outcome: 'FORBIDDEN' };
    if (echoed && response.status === 200 && Object.keys(data).length === 5 && data.allowed === true && permits(data.role, request.action)) return { outcome: 'ALLOWED', role: data.role };
    return { outcome: 'UNAVAILABLE' };
  } catch { return { outcome: 'UNAVAILABLE' }; }
}
