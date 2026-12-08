// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { AccessRequest, signDiagramToken } from '../../../libs/diagram-access/src';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { AccessOutcome, readJson, resolveServiceAccess } from '../../../libs/service-auth/src';
import { AccessConfig, assertAccessUrl } from './access-config';

export type { AccessOutcome };
export { readJson };

/** Asks the Project Service on every call (no cache, no retry, one deadline); never throws. See libs/service-auth. */
export const resolveDiagramAccess = (request: AccessRequest, options: AccessConfig['project'] & { timeoutMs?: number }): Promise<AccessOutcome> =>
  resolveServiceAccess(request, { url: () => assertAccessUrl(options.url), sign: (r) => signDiagramToken(r, options.key, options.keyId), timeoutMs: options.timeoutMs });
