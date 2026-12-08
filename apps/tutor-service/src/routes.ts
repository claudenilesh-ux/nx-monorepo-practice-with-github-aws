import express, { Router } from 'express';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { AccessRequest } from '../../../libs/diagram-access/src';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { AUTH_ERRORS, AccessOutcome, ClerkConfig, failWith, projectAccess, userGuard } from '../../../libs/service-auth/src';
import { handleAnswer } from './ai/answer';
import { handleLesson } from './ai/lesson';
import { handleReference } from './ai/reference';
import { handleSpeech } from './ai/speech';
import { handleIcons } from './ai/studio';
import { handleTranscribe } from './ai/transcribe';
import { Handler, bridge } from './fetch-bridge';
import { rateLimit } from './rate-limit';

const errors = { ...AUTH_ERRORS, RATE_LIMITED: [429, 'Too many requests. Try again shortly.'] } as const;
export const fail = failWith(errors);

const KB = 1024, MB = 1_000_000;
/** The six AI routes: handler, body limit (the handler's own checks plus framing) and rate bucket (T3). */
export const ROUTES: Record<string, [Handler, number, 'heavy' | 'light']> = {
  lesson: [handleLesson, 5 * MB, 'heavy'],
  answer: [handleAnswer, 64 * KB, 'heavy'],
  icons: [handleIcons, 16 * KB, 'light'],
  reference: [handleReference, 5 * MB, 'light'],
  speech: [handleSpeech, 4 * KB, 'light'],
  transcribe: [handleTranscribe, 10.5 * MB, 'light'],
};
export const PER_MINUTE = { heavy: 10, light: 60 };

type Options = { clerk: ClerkConfig & { jwtKey?: string }; resolve: (request: AccessRequest) => Promise<AccessOutcome>; now?: () => number };

/** POST /api/v1/projects/:projectId/tutor/<op>: CORS, no-store, Clerk session, project WRITE, size, rate limit, handler. */
export function tutorRouter({ clerk, resolve, now }: Options): Router {
  const router = express.Router();
  const guard = userGuard({ ...clerk, methods: 'POST, OPTIONS' }, fail);
  const access = projectAccess('WRITE', resolve, fail);
  const tooLarge = (res: express.Response) => fail(res, 'PAYLOAD_TOO_LARGE');
  const limits = { heavy: rateLimit(PER_MINUTE.heavy, 'heavy', refuse, now), light: rateLimit(PER_MINUTE.light, 'light', refuse, now) };
  function refuse(res: express.Response, retryAfter: number) { res.set('Retry-After', String(retryAfter)); fail(res, 'RATE_LIMITED'); }
  for (const [op, [handler, limit, bucket]] of Object.entries(ROUTES)) {
    const path = `/api/v1/projects/:projectId/tutor/${op}`;
    router.options(path, guard[0]);
    router.post(path, ...guard, access,
      (req, res, next) => (Number(req.get('content-length')) > limit ? (res.set('Connection', 'close'), tooLarge(res)) : next()),
      limits[bucket], bridge(handler, limit, tooLarge));
  }
  return router;
}
