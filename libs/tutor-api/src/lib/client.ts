// The tutor-service client, shared by web and React Native: only fetch and URL, no DOM, no Clerk SDK.

export const TUTOR_OPS = ['lesson', 'answer', 'icons', 'reference', 'steps', 'speech', 'transcribe', 'edit', 'character'] as const;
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
export function refusalText(status: number, retryAfter?: string | null, code?: string): string {
  if (code === 'DAILY_LIMIT') return "You have used today's AI requests. You get more tomorrow.";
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
    return new Response(JSON.stringify({ error: refusalText(response.status, response.headers.get('retry-after'), code) }), { status: response.status, headers: { 'content-type': 'application/json' } });
  };
}

/**
 * C3 structured AI editing: the body of `POST …/tutor/edit`. Exactly these four keys (I14: no chat history, messages,
 * notes or prefs). Shapes are canvas-core's `EditRequest`; this library imports nothing, so they are opaque here.
 */
export type EditStoryRequest = { base: { projectId: string; story: string; revision: number; documentHash: string }; scope: unknown; summary: unknown; instruction: string };
/** The answer as sent: a plan (validate it with canvas-core `parseEditPlan` before use) or a refusal. */
export type EditStoryResult =
  | { ok: true; answer: { plan: unknown } | { refusal: { code: string; message: string; scenes?: string[] } } }
  | { ok: false; status: number; message: string };

/** Ask tutor-service for an edit plan. Never throws for an HTTP refusal; a body that is neither a plan nor a refusal is an error. */
export async function editStory(options: TutorClientOptions, request: EditStoryRequest, signal?: AbortSignal): Promise<EditStoryResult> {
  const body = JSON.stringify({ base: request.base, scope: request.scope, summary: request.summary, instruction: request.instruction });
  const response = await tutorClient(options)('/api/edit', { method: 'POST', headers: { 'content-type': 'application/json' }, body, signal });
  const json = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (!response.ok) return { ok: false, status: response.status, message: typeof json?.error === 'string' ? json.error : refusalText(response.status, response.headers.get('retry-after')) };
  const refusal = json?.refusal as { code?: unknown; message?: unknown; scenes?: unknown } | undefined;
  if (json && 'plan' in json && Object.keys(json).length === 1) return { ok: true, answer: { plan: json.plan } };
  if (json && Object.keys(json).length === 1 && refusal && typeof refusal.code === 'string' && typeof refusal.message === 'string' && (refusal.scenes === undefined || (Array.isArray(refusal.scenes) && refusal.scenes.every((s) => typeof s === 'string'))))
    return { ok: true, answer: { refusal: { code: refusal.code, message: refusal.message, ...(refusal.scenes !== undefined && { scenes: refusal.scenes as string[] }) } } };
  return { ok: false, status: response.status, message: refusalText(500) };
}
