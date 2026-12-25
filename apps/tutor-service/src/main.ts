// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { TUTOR_CHARACTER_PATH, signTutorToken } from '../../../libs/diagram-access/src';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { assertLoopbackUrl, readJson, resolveServiceAccess, withDeadline } from '../../../libs/service-auth/src';
import { loadTutorConfig } from './config';
import type { CountCharacter } from './ai/character';
import { tutorRouter } from './routes';
import { createApp } from './service';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { TUTOR_RESOLVE_PATH } from '../../../libs/diagram-access/src';

const { host, port, clerk, project, editPlanner, characterKey, dailyLimit } = loadTutorConfig();
const resolve = (request: Parameters<typeof signTutorToken>[0]) => resolveServiceAccess(request, {
  url: () => assertLoopbackUrl(project.url, TUTOR_RESOLVE_PATH),
  sign: (r) => signTutorToken(r, project.key, project.keyId),
});
// V3.05: the month's count of AI characters lives with the Project Service's Redis; no answer means not counted, so not made
const countCharacter: CountCharacter = (request, step) => withDeadline(2000, null, async ({ transport, body }) => {
  const url = new URL(TUTOR_CHARACTER_PATH, assertLoopbackUrl(project.url, TUTOR_RESOLVE_PATH));
  const response = await fetch(url, { method: 'POST', redirect: 'error', signal: transport, body: JSON.stringify({ ...request, ...step }),
    headers: { authorization: `Bearer ${signTutorToken(request, project.key, project.keyId)}`, 'content-type': 'application/json' } });
  return response.ok ? readJson(response, body) : null;
});
const app = createApp(tutorRouter({ clerk, resolve, editPlanner, countCharacter, characterKey, dailyLimit }));
const server = app.listen(port, host, () => console.log(`tutor-service listening on ${host}:${port}`));

let stopping = false;
const stop = (signal: string) => {
  if (stopping) return;
  stopping = true;
  console.log(`tutor-service stopping (${signal})`);
  setTimeout(() => server.closeAllConnections(), 3000); // a lesson stream may be open
  setTimeout(() => process.exit(1), 8000);
  server.close(() => process.exit(0));
  server.closeIdleConnections();
};
process.on('SIGINT', () => stop('SIGINT'));
process.on('SIGTERM', () => stop('SIGTERM'));
