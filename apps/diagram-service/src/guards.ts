import { clerkMiddleware, createClerkClient, getAuth } from '@clerk/express';
import { RequestHandler, Response } from 'express';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { AccessRequest, DiagramAction, isProjectId, isUserId, permits } from '../../../libs/diagram-access/src';
import { AccessOutcome } from './access-client';
import { AccessConfig } from './access-config';

const errors = {
  VALIDATION_ERROR: [400, 'Invalid request'],
  UNAUTHORIZED: [401, 'Authentication required'],
  FORBIDDEN: [403, 'You do not have permission for this action'],
  PROJECT_NOT_FOUND: [404, 'Project not found'],
  VERSION_NOT_FOUND: [404, 'Version not found'],
  REVISION_CONFLICT: [409, 'The diagram has changed since it was loaded'],
  IDEMPOTENCY_KEY_REUSED: [409, 'This operation ID was already used for a different save'],
  VERSION_LIMIT_REACHED: [409, 'This project already has the maximum number of versions'],
  DIAGRAM_NOT_SAVED: [409, 'Save the diagram before creating a version'],
  PAYLOAD_TOO_LARGE: [413, 'Request body is too large'],
  ACCESS_UNAVAILABLE: [503, 'Authorization is unavailable'],
  DIAGRAM_UNAVAILABLE: [503, 'Diagram storage is unavailable'],
} as const;

export type ErrorCode = keyof typeof errors;
export function fail(response: Response, code: ErrorCode, details: { currentRevision?: number } = {}) {
  const [status, message] = errors[code];
  response.status(status).json({ error: { code, message, ...details } });
}

/**
 * Verified Clerk Bearer session only; sets res.locals.userId. Mount it before any protected route.
 * `jwtKey` is Clerk's networkless verification key, used by tests; runtime configuration never supplies it.
 */
export function userGuard({ publishableKey, secretKey, origin, jwtKey }: AccessConfig['clerk'] & { jwtKey?: string }): RequestHandler[] {
  // An own client, so an inherited CLERK_JWT_KEY or CLERK_API_URL cannot change which instance is trusted.
  const clerkClient = createClerkClient({ publishableKey, secretKey, jwtKey });
  const verify = clerkMiddleware({ clerkClient, publishableKey, secretKey, authorizedParties: [origin] });
  return [
    (request, response, next) => {
      response.set('Cache-Control', 'no-store');
      response.vary('Origin');
      if (request.get('Origin') === origin) {
        response.set('Access-Control-Allow-Origin', origin);
        response.set('Access-Control-Allow-Methods', 'GET, PUT, POST, OPTIONS');
        response.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      }
      if (request.method === 'OPTIONS') { response.sendStatus(204); return; }
      if (!/^Bearer\s+\S+$/i.test(request.get('Authorization') || '')) { fail(response, 'UNAUTHORIZED'); return; }
      delete request.headers.cookie;
      next();
    },
    // Verifier failures are answered here, so no route can leak them through a default error page.
    (request, response, next) => { verify(request, response, (error?: unknown) => (error ? fail(response, 'ACCESS_UNAVAILABLE') : next())); },
    (request, response, next) => {
      const auth = getAuth(request, { acceptsToken: 'session_token' });
      if (!auth.isAuthenticated || !isUserId(auth.userId)) { fail(response, 'UNAUTHORIZED'); return; }
      response.locals.userId = auth.userId;
      next();
    },
  ];
}

/** The route chooses the action; the user comes from userGuard and the project from the :projectId route parameter. */
export function projectAccess(action: DiagramAction, resolve: (request: AccessRequest) => Promise<AccessOutcome>): RequestHandler {
  return async (request, response, next) => {
    const userId: unknown = response.locals.userId;
    const projectId = request.params.projectId;
    response.set('Cache-Control', 'no-store');
    if (!isUserId(userId)) { fail(response, 'UNAUTHORIZED'); return; }
    if (!isProjectId(projectId)) { fail(response, 'VALIDATION_ERROR'); return; }
    let result: AccessOutcome | undefined;
    try { result = await resolve({ userId, projectId, action }); } catch { /* Answered as unavailable below. */ }
    // The role is re-checked against the route's action: an inconsistent ALLOWED is a dependency fault, never access.
    if (result?.outcome === 'ALLOWED' && permits(result.role, action)) { response.locals.accessRole = result.role; next(); return; }
    fail(response, result?.outcome === 'FORBIDDEN' ? 'FORBIDDEN' : result?.outcome === 'NOT_FOUND' ? 'PROJECT_NOT_FOUND' : 'ACCESS_UNAVAILABLE');
  };
}
