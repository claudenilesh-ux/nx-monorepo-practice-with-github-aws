import { RequestHandler } from 'express';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { AccessRequest, DiagramAction } from '../../../libs/diagram-access/src';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { AUTH_ERRORS, failWith, projectAccess as sharedProjectAccess, userGuard as sharedUserGuard } from '../../../libs/service-auth/src';
import { AccessOutcome } from './access-client';
import { AccessConfig } from './access-config';

const errors = {
  ...AUTH_ERRORS,
  VERSION_NOT_FOUND: [404, 'Version not found'],
  REVISION_CONFLICT: [409, 'The diagram has changed since it was loaded'],
  IDEMPOTENCY_KEY_REUSED: [409, 'This operation ID was already used for a different save'],
  VERSION_LIMIT_REACHED: [409, 'This project already has the maximum number of versions'],
  DIAGRAM_NOT_SAVED: [409, 'Save the diagram before creating a version'],
  LEGACY_READ_ONLY: [409, 'This project is edited on the canvas now'],
  CANVAS_READ_ONLY: [409, 'This canvas cannot be changed right now'],
  DIAGRAM_UNAVAILABLE: [503, 'Diagram storage is unavailable'],
} as const;

export type ErrorCode = keyof typeof errors;
export const fail: (response: Parameters<ReturnType<typeof failWith>>[0], code: ErrorCode, details?: { currentRevision?: number }) => void = failWith(errors);

/** Verified Clerk Bearer session only; sets res.locals.userId (libs/service-auth). `jwtKey` is for tests only. */
export const userGuard = (clerk: AccessConfig['clerk'] & { jwtKey?: string }): RequestHandler[] => sharedUserGuard(clerk, fail);

/** The route chooses the action; the user comes from userGuard and the project from the :projectId route parameter. */
export const projectAccess = (action: DiagramAction, resolve: (request: AccessRequest) => Promise<AccessOutcome>): RequestHandler =>
  sharedProjectAccess(action, resolve, fail);
