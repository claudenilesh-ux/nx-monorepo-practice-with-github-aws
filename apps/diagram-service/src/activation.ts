// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { isIsolatedKeyId } from '../../../libs/diagram-access/src';
import { AccessConfig } from './access-config';
import { RuntimeConfig } from './config';

const VARIABLE = 'DIAGRAM_PERSISTENCE';
const ISOLATED = 'isolated-test';
/** The launcher's Project Service; its projects are real development data. */
const DEVELOPMENT_PROJECT_PORT = '3001';

/**
 * Off unless DIAGRAM_PERSISTENCE=isolated-test. That value is honoured only in test mode, where the runtime target guard
 * already allows nothing but the isolated database and role. There is deliberately no value that enables persistence for
 * normal development: that needs a code change once the 13.06 deletion lifecycle is accepted. Anything unsafe stops startup.
 */
export function persistenceRequested(env: NodeJS.ProcessEnv, runtime: Pick<RuntimeConfig, 'test'>): boolean {
  const value = env[VARIABLE];
  if (value === undefined || value === '') return false;
  if (value !== ISOLATED || !runtime.test) throw new Error(`Invalid ${VARIABLE}: diagram persistence is limited to isolated tests`);
  return true;
}

interface IsolatedAccess { clerk: Pick<AccessConfig['clerk'], 'publishableKey' | 'secretKey'>; project: Pick<AccessConfig['project'], 'url' | 'keyId'> }

/**
 * Stricter than loadAccessConfig, for the isolated path only. Clerk: both keys must be development keys, so no production
 * session is ever accepted. Project Service: not the development port (an early configuration error only), and a reserved
 * key ID, which a Project Service accepts only in its isolated test profile and after checking its live database identity.
 */
export function assertIsolatedAccess({ clerk, project }: IsolatedAccess): void {
  if (!clerk.publishableKey.startsWith('pk_test_') || !clerk.secretKey.startsWith('sk_test_')) {
    throw new Error('Diagram persistence requires Clerk development keys');
  }
  if (new URL(project.url).port === DEVELOPMENT_PROJECT_PORT || !isIsolatedKeyId(project.keyId)) {
    throw new Error('Diagram persistence requires an isolated Project Service and an isolated-test signing key');
  }
}
