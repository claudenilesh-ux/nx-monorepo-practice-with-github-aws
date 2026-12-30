import express, { Router } from 'express';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { AccessRequest } from '../../../libs/diagram-access/src';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { AUTH_ERRORS, AccessOutcome, ClerkConfig, failWith, projectAccess, userGuard } from '../../../libs/service-auth/src';
import { handleAnswer } from './ai/answer';
import { type CountCharacter, handleCharacter } from './ai/character';
import { handleEdit } from './ai/edit';
import { handleLesson } from './ai/lesson';
import { handleReference } from './ai/reference';
import { handleSpeech } from './ai/speech';
import { handleSteps } from './ai/steps';
import { handleIcons } from './ai/studio';
import { handleTranscribe } from './ai/transcribe';
import type { EditPlanner } from './config';
import { Handler, bridge } from './fetch-bridge';
import { rateLimit } from './rate-limit';

const errors = { ...AUTH_ERRORS, RATE_LIMITED: [429, 'Too many requests. Try again shortly.'],
  DAILY_LIMIT: [429, "You have used today's AI requests. You get more tomorrow."],
  PROVIDER_TIMEOUT: [504, 'The AI took too long to answer. Nothing was changed. Try again.'] } as const;
export const fail = failWith(errors);

const KB = 1024, MB = 1_000_000;
const S = 1000;
/**
 * The AI routes: handler, body limit (the handler's own checks plus framing), rate bucket (T3) and the one absolute
 * deadline of the operation, retries and streams included (C1 Q5; speech is per clip).
 */
export const ROUTES: Record<string, [Handler, number, 'heavy' | 'light', number]> = {
  lesson: [handleLesson, 5 * MB, 'heavy', 90 * S],
  answer: [handleAnswer, 64 * KB, 'heavy', 120 * S], // AC.03: the text, then up to 100 s for its demo (DEMO_MS)
  icons: [handleIcons, 16 * KB, 'light', 60 * S],
  reference: [handleReference, 5 * MB, 'light', 20 * S],
  steps: [handleSteps, 32 * KB, 'light', 10 * S], // AC.05 R3: a step card with the learner's own example; no AI call
  speech: [handleSpeech, 4 * KB, 'light', 15 * S],
  transcribe: [handleTranscribe, 10.5 * MB, 'light', 30 * S],
  edit: [handleEdit, 32 * KB, 'heavy', 30 * S], // C3.3: 32 KB (EDIT_LIMITS.body)
  character: [() => Promise.reject(new Error('character needs its caller')), 2 * MB, 'heavy', 30 * S], // V3.05: the router gives it the user
};
export const PER_MINUTE = { heavy: 10, light: 60 };

/** deadlines: tests only, shorter deadlines per route (ms) */
/** editPlanner: C3 §4.8, from the configuration read at start (deterministic unless switched and authorised) */
/** V3.05 stage 2: without countCharacter no AI character is made; without characterKey (paid) none from a picture */
/** dailyLimit: big AI requests per person and UTC day (small ones: ten times that); unset, none. Counted beside the characters */
type Options = { dailyLimit?: number; countCharacter?: CountCharacter; characterKey?: string; editPlanner?: EditPlanner; clerk: ClerkConfig & { jwtKey?: string }; resolve: (request: AccessRequest) => Promise<AccessOutcome>; now?: () => number; deadlines?: Partial<Record<string, number>> };

/** POST /api/v1/projects/:projectId/tutor/<op>: CORS, no-store, Clerk session, project WRITE, size, rate limit, handler under its deadline. */
export function tutorRouter({ clerk, resolve, now, deadlines = {}, editPlanner = 'deterministic', countCharacter = async () => null, characterKey, dailyLimit }: Options): Router {
  const router = express.Router();
  const guard = userGuard({ ...clerk, methods: 'POST, OPTIONS' }, fail);
  const access = projectAccess('WRITE', resolve, fail);
  const tooLarge = (res: express.Response) => fail(res, 'PAYLOAD_TOO_LARGE');
  const limits = { heavy: rateLimit(PER_MINUTE.heavy, 'heavy', refuse, now), light: rateLimit(PER_MINUTE.light, 'light', refuse, now) };
  function refuse(res: express.Response, retryAfter: number) { res.set('Retry-After', String(retryAfter)); fail(res, 'RATE_LIMITED'); }
  // ponytail: counts every request that passes the checks before it, also one the AI then fails; refund if members notice
  const today = (bucket: 'heavy' | 'light'): express.RequestHandler => async (req, res, next) => {
    if (dailyLimit === undefined) { next(); return; }
    const spot = await countCharacter({ userId: res.locals.userId, projectId: String(req.params.projectId), action: 'WRITE' }, { step: 'day', bucket, limit: bucket === 'heavy' ? dailyLimit : dailyLimit * 10 }).catch(() => null);
    if (spot?.allowed === true) { next(); return; }
    if (spot?.allowed !== false) { fail(res, 'ACCESS_UNAVAILABLE'); return; } // not counted, so not made
    res.set('Retry-After', String(spot.resets)); fail(res, 'DAILY_LIMIT');
  };
  const timedOut = (res: express.Response) => fail(res, 'PROVIDER_TIMEOUT');
  for (const [op, [handler, limit, bucket, deadline]] of Object.entries(ROUTES)) {
    const path = `/api/v1/projects/:projectId/tutor/${op}`;
    const options = { limit, tooLarge, deadline: deadlines[op] ?? deadline, timedOut, route: op };
    router.options(path, guard[0]);
    router.post(path, ...guard, access,
      (req, res, next) => (Number(req.get('content-length')) > limit ? (res.set('Connection', 'close'), tooLarge(res)) : next()),
      limits[bucket], today(bucket), op === 'character'
        ? (req, res, next) => bridge((r) => handleCharacter(r, (step) => countCharacter({ userId: res.locals.userId, projectId: String(req.params.projectId), action: 'WRITE' }, step), characterKey), options)(req, res, next)
        : bridge(op === 'edit' ? (r) => handleEdit(r, editPlanner) : handler, options));
  }
  return router;
}
