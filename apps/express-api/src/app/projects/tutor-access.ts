import type { PrismaClient } from '../../generated/prisma/client';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { isIsolatedKeyId, isLocalDevelopmentKeyId, verifyTutorToken } from '../../../../../libs/diagram-access/src';
import { getRedis } from '../redis/redis-runtime';
import { getPrisma } from '../database/prisma';
import { characterMeter } from './character-meter';
import { diagramAccessRouter, fingerprint } from './diagram-access';
import { parseServicePublicKeys } from './notification-access-runtime';
import { getAccessibleProject } from './projects.service';

/**
 * V2.03 unit 03 (G1): tutor-service keys come from their own variable, may never repeat a Diagram or Notification key,
 * and never use the reserved isolated-test / local-development key IDs (those carry persistence meaning; the tutor writes
 * nothing). Empty means every call is rejected.
 */
export function tutorPublicKeys(env: NodeJS.ProcessEnv): Record<string, string> {
  const keys = parseServicePublicKeys(env.TUTOR_SERVICE_PUBLIC_KEYS);
  if (Object.keys(keys).some((id) => isIsolatedKeyId(id) || isLocalDevelopmentKeyId(id))) throw new Error('Tutor service keys may not use reserved key IDs');
  const others = new Set([env.DIAGRAM_SERVICE_PUBLIC_KEYS, env.NOTIFICATION_SERVICE_PUBLIC_KEYS].flatMap((raw) => Object.values(parseServicePublicKeys(raw))).map(fingerprint));
  if (Object.values(keys).some((key) => others.has(fingerprint(key)))) throw new Error('Tutor, Diagram and Notification service keys must differ');
  return keys;
}

/** Mounted at /internal/v1/tutor-access: may this user WRITE this project? The same checks as diagram access, its own identity. Also counts AI characters (V3.05 stage 2). */
export function internalTutorRouter(env: NodeJS.ProcessEnv = process.env, prisma: () => PrismaClient = getPrisma) {
  return diagramAccessRouter({
    keys: tutorPublicKeys(env),
    verify: verifyTutorToken,
    character: characterMeter(getRedis),
    resolveRole: async (userId, projectId) => (await getAccessibleProject(userId, projectId, prisma())).accessRole,
  });
}
