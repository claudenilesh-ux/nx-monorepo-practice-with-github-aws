// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { signTutorToken } from '../../../libs/diagram-access/src';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { assertLoopbackUrl, resolveServiceAccess } from '../../../libs/service-auth/src';
import { loadTutorConfig } from './config';
import { tutorRouter } from './routes';
import { createApp } from './service';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { TUTOR_RESOLVE_PATH } from '../../../libs/diagram-access/src';

const { host, port, clerk, project, editPlanner } = loadTutorConfig();
const resolve = (request: Parameters<typeof signTutorToken>[0]) => resolveServiceAccess(request, {
  url: () => assertLoopbackUrl(project.url, TUTOR_RESOLVE_PATH),
  sign: (r) => signTutorToken(r, project.key, project.keyId),
});
const app = createApp(tutorRouter({ clerk, resolve, editPlanner }));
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
