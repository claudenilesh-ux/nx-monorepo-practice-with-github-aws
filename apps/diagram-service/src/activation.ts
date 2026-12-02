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

/**
 * The Project Service must be an isolated one too. The key ID prefix is the binding: the development Project Service
 * does not know an isolated-test key, so even a wrongly pointed URL can authorize nothing.
 */
export function assertIsolatedProject({ url, keyId }: { url: string; keyId: string }): void {
  if (new URL(url).port === DEVELOPMENT_PROJECT_PORT || !keyId.startsWith(`${ISOLATED}-`)) {
    throw new Error('Diagram persistence requires an isolated Project Service and an isolated-test signing key');
  }
}
