// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { isIsolatedKeyId, isLocalDevelopmentKeyId } from '../../../libs/diagram-access/src';
import { AccessConfig } from './access-config';
import { RuntimeConfig } from './config';

const VARIABLE = 'DIAGRAM_PERSISTENCE';
export const ISOLATED = 'isolated-test';
/** 13.07 R8: the ordinary local-development profile. Off by default; the launcher sets it only after its preflight. */
export const LOCAL = 'local-development';
export type PersistenceMode = typeof ISOLATED | typeof LOCAL;
/** The launcher's Project Service; its projects are real development data. */
const DEVELOPMENT_PROJECT_PORT = '3001';

/**
 * Off unless DIAGRAM_PERSISTENCE is set. Each value binds one runtime: isolated-test only in test mode, where the target
 * guard allows nothing but the isolated database and role; local-development only in the development runtime, where it
 * allows nothing but `archloom_diagrams` / `archloom_diagrams_dev` on loopback. Anything else stops startup.
 */
export function persistenceMode(env: NodeJS.ProcessEnv, runtime: Pick<RuntimeConfig, 'test'>): PersistenceMode | null {
  const value = env[VARIABLE];
  if (value === undefined || value === '') return null;
  if (value === ISOLATED && runtime.test) return ISOLATED;
  if (value === LOCAL && !runtime.test) return LOCAL;
  throw new Error(`Invalid ${VARIABLE}: isolated-test needs test mode, local-development needs the development runtime`);
}

interface ModeAccess { clerk: Pick<AccessConfig['clerk'], 'publishableKey' | 'secretKey'>; project: Pick<AccessConfig['project'], 'url' | 'keyId'> }

/**
 * Stricter than loadAccessConfig. Clerk: both keys must be development keys in either mode, so no production session is
 * ever accepted; only a live release (liveRelease has checked its production keys) runs the local profile without them. Isolated: never the development Project Service, and a reserved isolated-test- key that a Project Service
 * accepts only in its isolated test profile. Local development: exactly the launcher's Project Service and a reserved
 * local-development- key, so a signing identity of one profile is never valid in the other.
 */
export function assertModeAccess(mode: PersistenceMode, { clerk, project }: ModeAccess, live = false): void {
  if (live && mode !== LOCAL) throw new Error('A live release cannot use isolated persistence');
  if (!live && (!clerk.publishableKey.startsWith('pk_test_') || !clerk.secretKey.startsWith('sk_test_'))) {
    throw new Error('Diagram persistence requires Clerk development keys');
  }
  const port = new URL(project.url).port;
  if (mode === ISOLATED && (port === DEVELOPMENT_PROJECT_PORT || !isIsolatedKeyId(project.keyId))) {
    throw new Error('Diagram persistence requires an isolated Project Service and an isolated-test signing key');
  }
  if (mode === LOCAL && (port !== DEVELOPMENT_PROJECT_PORT || !isLocalDevelopmentKeyId(project.keyId))) {
    throw new Error('Local diagram persistence requires the development Project Service and a local-development signing key');
  }
}

/**
 * V2.03C-U3 (U3-Q6): ARCHLOOM_CANVAS_DOCUMENT=1 mounts the /canvas routes beside the others; unset, empty or 0 leaves
 * them off (the default). It never grants a write: the database's write authority decides that per project.
 */
export function canvasDocumentEnabled(env: NodeJS.ProcessEnv): boolean {
  const value = env.ARCHLOOM_CANVAS_DOCUMENT;
  if (value === undefined || value === '' || value === '0') return false;
  if (value === '1') return true;
  throw new Error('Invalid ARCHLOOM_CANVAS_DOCUMENT');
}

/**
 * C2a §9.1 (R-3): the canvas write format W, read once at startup. Unset: 1 (today). Exactly "1" or "2"; anything else
 * (empty, " 2", "02", "3") stops startup before listening. Every instance of one environment must use the same value.
 */
export function canvasWriteFormat(env: NodeJS.ProcessEnv): 1 | 2 {
  const value = env.DIAGRAM_CANVAS_WRITE_FORMAT;
  if (value === undefined || value === '1') return 1;
  if (value === '2') return 2;
  throw new Error('Invalid DIAGRAM_CANVAS_WRITE_FORMAT');
}
