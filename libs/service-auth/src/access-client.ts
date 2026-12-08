// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { AccessRequest, ProjectRole, permits } from '../../diagram-access/src';

export type AccessOutcome = { outcome: 'ALLOWED'; role: ProjectRole } | { outcome: 'FORBIDDEN' | 'NOT_FOUND' | 'UNAVAILABLE' };

const MAX_BYTES = 1024;

export async function readJson(response: Response): Promise<Record<string, unknown>> {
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

/** Exactly { error: { code: 'PROJECT_NOT_FOUND', message: <text> } }; any other 404 (an unmatched route, a proxy) proves nothing. */
function isProjectNotFound(data: Record<string, unknown>): boolean {
  const error = data.error as Record<string, unknown> | null | undefined;
  return Object.keys(data).length === 1 && !!error && typeof error === 'object' && Object.keys(error).length === 2 &&
    error.code === 'PROJECT_NOT_FOUND' && typeof error.message === 'string' && error.message !== '';
}

/**
 * Asks the Project Service on every call: nothing is cached or retried. One deadline, counted from entry, covers
 * validation, signing, connect, headers, body and parsing; no answer is accepted after it.
 * Only an exact, request-bound answer allows or denies; everything else is UNAVAILABLE. Never throws.
 */
/** `url` checks the endpoint (throws when it is not allowed); `sign` makes this service's request-bound token. */
export type ResolveOptions = { url: () => URL; sign: (request: AccessRequest) => string; timeoutMs?: number };

export async function resolveServiceAccess(request: AccessRequest, options: ResolveOptions): Promise<AccessOutcome> {
  try {
    const timeoutMs = options.timeoutMs ?? 2000;
    const started = performance.now();
    const signal = AbortSignal.timeout(timeoutMs);
    // Synchronous work can delay the abort timer, so the clock is also checked before sending and after parsing.
    const assertInTime = () => { if (performance.now() - started >= timeoutMs) throw new Error('Deadline exceeded'); };
    const url = options.url();
    const token = options.sign(request);
    assertInTime();
    const response = await fetch(url, {
      method: 'POST', redirect: 'error', signal,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(request),
    });
    if (![200, 403, 404].includes(response.status)) {
      await response.body?.cancel();
      return { outcome: 'UNAVAILABLE' };
    }
    const data = await readJson(response);
    assertInTime();
    if (response.status === 404) return { outcome: isProjectNotFound(data) ? 'NOT_FOUND' : 'UNAVAILABLE' };
    const echoed = data.userId === request.userId && data.projectId === request.projectId && data.action === request.action;
    if (echoed && response.status === 403 && Object.keys(data).length === 4 && data.allowed === false) return { outcome: 'FORBIDDEN' };
    if (echoed && response.status === 200 && Object.keys(data).length === 5 && data.allowed === true && permits(data.role, request.action)) return { outcome: 'ALLOWED', role: data.role };
    return { outcome: 'UNAVAILABLE' };
  } catch { return { outcome: 'UNAVAILABLE' }; }
}
