import { Response } from 'express';

/** The codes every service shares; a service adds its own and builds its `fail` with `failWith`. */
export const AUTH_ERRORS = {
  VALIDATION_ERROR: [400, 'Invalid request'],
  UNAUTHORIZED: [401, 'Authentication required'],
  FORBIDDEN: [403, 'You do not have permission for this action'],
  PROJECT_NOT_FOUND: [404, 'Project not found'],
  PAYLOAD_TOO_LARGE: [413, 'Request body is too large'],
  ACCESS_UNAVAILABLE: [503, 'Authorization is unavailable'],
} as const;

export type ErrorTable = Record<string, readonly [number, string]>;
export type AuthErrorCode = keyof typeof AUTH_ERRORS;
export type Fail<C extends string = string> = (response: Response, code: C, details?: Record<string, unknown>) => void;

/** `{ error: { code, message, ...details } }` with the table's status. */
export function failWith<T extends ErrorTable>(table: T): Fail<Extract<keyof T, string>> {
  return (response, code, details = {}) => {
    const [status, message] = table[code];
    response.status(status).json({ error: { code, message, ...details } });
  };
}
