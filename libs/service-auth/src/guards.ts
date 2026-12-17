import { clerkMiddleware, createClerkClient, getAuth } from '@clerk/express';
import { RequestHandler } from 'express';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { AccessRequest, DiagramAction, isProjectId, isUserId, permits } from '../../diagram-access/src';
import { AccessOutcome } from './access-client';
import { AuthErrorCode, Fail } from './errors';

/**
 * Verified Clerk Bearer session only; sets res.locals.userId. Mount it before any protected route.
 * `jwtKey` is Clerk's networkless verification key, used by tests; runtime configuration never supplies it.
 */
export type ClerkConfig = { publishableKey: string; secretKey: string; origin: string };

export function userGuard({ publishableKey, secretKey, origin, jwtKey, methods = 'GET, PUT, POST, OPTIONS' }: ClerkConfig & { jwtKey?: string; methods?: string }, fail: Fail<AuthErrorCode>): RequestHandler[] {
  // An own client, so an inherited CLERK_JWT_KEY or CLERK_API_URL cannot change which instance is trusted.
  const clerkClient = createClerkClient({ publishableKey, secretKey, jwtKey });
  // azp is checked for browsers (they send Origin). Native clients send no Origin and their Clerk tokens carry no azp;
  // a Bearer token (cookies are dropped below) is never ambient, so skipping azp there opens no CSRF path.
  const browser = clerkMiddleware({ clerkClient, publishableKey, secretKey, authorizedParties: [origin] });
  const native = clerkMiddleware({ clerkClient, publishableKey, secretKey });
  const verify: RequestHandler = (request, response, next) => (request.get('Origin') === undefined ? native : browser)(request, response, next);
  return [
    (request, response, next) => {
      response.set('Cache-Control', 'no-store');
      response.vary('Origin');
      if (request.get('Origin') === origin) {
        response.set('Access-Control-Allow-Origin', origin);
        response.set('Access-Control-Allow-Methods', methods);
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
      // Without Origin a token may only lack azp (native) or carry ours: a token minted for another party stays refused.
      const azp = auth.isAuthenticated ? auth.sessionClaims?.azp : undefined;
      if (!auth.isAuthenticated || !isUserId(auth.userId) || (azp !== undefined && azp !== origin)) { fail(response, 'UNAUTHORIZED'); return; }
      response.locals.userId = auth.userId;
      next();
    },
  ];
}

/** The route chooses the action; the user comes from userGuard and the project from the :projectId route parameter. */
export function projectAccess(action: DiagramAction, resolve: (request: AccessRequest) => Promise<AccessOutcome>, fail: Fail<AuthErrorCode>): RequestHandler {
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
