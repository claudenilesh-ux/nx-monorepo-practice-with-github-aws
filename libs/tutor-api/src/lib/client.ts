// The tutor-service client, shared by web and React Native: only fetch and URL, no DOM, no Clerk SDK.

export const TUTOR_OPS = ['lesson', 'answer', 'icons', 'reference', 'speech', 'transcribe'] as const;
export type TutorOp = (typeof TUTOR_OPS)[number];

/** Every refusal from tutor-service (and the auth chain in front of it) has this shape. */
export type TutorError = {
  error: {
    code: 'UNAUTHORIZED' | 'FORBIDDEN' | 'NOT_FOUND' | 'ACCESS_UNAVAILABLE' | 'PAYLOAD_TOO_LARGE' | 'RATE_LIMITED' | 'PROVIDER_TIMEOUT' | 'INTERNAL' | string;
    message: string;
  };
};

export type TutorClientOptions = {
  /** tutor-service origin, e.g. http://localhost:3004 */
  baseUrl: string;
  projectId: string;
  /** the host's Clerk session token (useAuth().getToken on web and Expo); null when signed out */
  getToken: () => Promise<string | null>;
  fetch?: typeof fetch;
  /** told of every refusal by the auth chain (401 session, 403/404 access lost, 413, 429, 503), after the reply is reworded */
  onError?: (status: number, code: string) => void;
};

/** What the learner reads for a refusal by the auth chain in front of the AI (the AI's own errors are already words). */
export function refusalText(status: number, retryAfter?: string | null): string {
  if (status === 401) return 'Your session has expired. Sign in again.';
  if (status === 403 || status === 404) return 'You no longer have edit access to this project.';
  if (status === 413) return 'That is too large to send.';
  if (status === 429) return `Too many requests. Try again in ${Number(retryAfter) > 0 ? `${Number(retryAfter)} seconds` : 'a moment'}.`;
  if (status === 503) return "The tutor can't check your access right now. Try again shortly.";
  if (status === 504) return 'The AI took too long to answer. Nothing was changed. Try again.';
  return 'The tutor had a problem. Try again.';
}

/**
 * A fetch for `<Tutor fetch={…}>`: the canvas calls `/api/<op>` (or `/api/tutor/<op>`); this sends it to
 * `${baseUrl}/api/v1/projects/${projectId}/tutor/<op>` with the session token. Only the last path segment is used, so
 * the token only ever goes to baseUrl, and any other path is refused without a request. No token: no request.
 */
export function tutorClient({ baseUrl, projectId, getToken, fetch: send = globalThis.fetch, onError }: TutorClientOptions): typeof fetch {
  const root = `${baseUrl.replace(/\/+$/, '')}/api/v1/projects/${encodeURIComponent(projectId)}/tutor/`;
  return async (input, init) => {
    if (typeof input !== 'string' && !(input instanceof URL)) throw new TypeError('tutorClient takes a URL, not a Request');
    const path = new URL(String(input), 'http://canvas').pathname;
    const op = path.match(/^\/api\/(?:tutor\/)?([a-z]+)$/)?.[1];
    if (!op || !(TUTOR_OPS as readonly string[]).includes(op)) throw new TypeError(`Not a tutor path: ${path}`);
    const token = await getToken();
    if (!token) throw new Error('Sign in to use the tutor');
    const headers = new Headers(init?.headers);
    headers.set('Authorization', `Bearer ${token}`);
    const response = await send(root + op, { ...init, headers });
    if (response.ok) return response;
    // the canvas reads `{ error: "words" }`; the auth chain answers `{ error: { code, message } }`: reword it
    const body = (await response.clone().json().catch(() => null)) as { error?: unknown } | null;
    if (!body || typeof body.error !== 'object' || body.error === null) return response;
    const code = String((body.error as { code?: unknown }).code ?? '');
    onError?.(response.status, code);
    return new Response(JSON.stringify({ error: refusalText(response.status, response.headers.get('retry-after')) }), { status: response.status, headers: { 'content-type': 'application/json' } });
  };
}
