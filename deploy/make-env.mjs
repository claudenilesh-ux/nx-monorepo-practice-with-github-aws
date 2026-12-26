#!/usr/bin/env node
// Writes the five apps' private settings for a new live server: fresh random passwords and signing keys, never printed.
// Usage: node deploy/make-env.mjs https://app.example.com   Then fill in every FILL_IN (Clerk and AI keys).
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';

const origin = process.argv[2] ?? '';
if (!/^https:\/\/([a-z0-9-]+\.)+[a-z]{2,}$/.test(origin)) { console.error('Usage: node deploy/make-env.mjs https://app.example.com'); process.exit(1); }
const files = Object.fromEntries(['express-api', 'diagram-service', 'notification-service', 'tutor-service', 'next-app'].map((app) => [app, `apps/${app}/.env.local`]));
const cleanup = 'apps/diagram-service/.env.cleanup.local';
const there = [...Object.values(files), cleanup].filter((file) => existsSync(file));
if (there.length) { console.error(`Nothing written, these exist already: ${there.join(', ')}`); process.exit(1); }

const password = () => randomBytes(24).toString('hex');
const pair = () => generateKeyPairSync('rsa', { modulusLength: 3072, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const pem = (key) => `"${key.trim().replaceAll('\n', '\\n')}"`;
const url = (role, secret, database) => `postgresql://${role}:${secret}@127.0.0.1:5432/${database}`;
const access = (path) => `http://[::1]:3001/internal/v1/${path}/resolve`;
const write = (file, values) => writeFileSync(file, Object.entries(values).map(([k, v]) => `${k}=${v}\n`).join(''), { mode: 0o600, flag: 'wx' });

// The names say "local-development" and "_dev": every guard, grant and stored row uses them, and they stay on this server.
const diagram = pair(), notification = pair(), tutor = pair();
const id = { diagram: 'local-development-live-1', notification: 'notification-live-1', tutor: 'tutor-live-1' };
const keys = (kid, { publicKey }) => `'${JSON.stringify({ [kid]: publicKey })}'`;
const publishable = 'FILL_IN_clerk_publishable_key', secret = 'FILL_IN_clerk_secret_key';

write(files['express-api'], {
  POSTGRES_USER: 'archloom_local', POSTGRES_PASSWORD: password(), DATABASE_URL: url('archloom_project_dev', password(), 'archloom'), REDIS_PASSWORD: password(),
  CORS_ORIGIN: origin, CLERK_PUBLISHABLE_KEY: publishable, CLERK_SECRET_KEY: secret,
  NOTIFICATION_SERVICE_PUBLIC_KEYS: keys(id.notification, notification), DIAGRAM_SERVICE_PUBLIC_KEYS: keys(id.diagram, diagram), TUTOR_SERVICE_PUBLIC_KEYS: keys(id.tutor, tutor),
});
write(files['diagram-service'], {
  DIAGRAM_DATABASE_URL: url('archloom_diagrams_dev', password(), 'archloom_diagrams'), DIAGRAM_CORS_ORIGIN: origin, DIAGRAM_CLERK_PUBLISHABLE_KEY: publishable, DIAGRAM_CLERK_SECRET_KEY: secret,
  DIAGRAM_ACCESS_URL: access('diagram-access'), DIAGRAM_SIGNING_KEY_ID: id.diagram, DIAGRAM_SIGNING_KEY: pem(diagram.privateKey), ARCHLOOM_CANVAS_DOCUMENT: '1', DIAGRAM_CANVAS_WRITE_FORMAT: '2',
});
write(cleanup, { DIAGRAM_CLEANUP_DATABASE_URL: url('archloom_diagrams_cleanup_dev', password(), 'archloom_diagrams') });
write(files['notification-service'], {
  DATABASE_URL: url('archloom_notification_dev', password(), 'archloom_notifications'), NOTIFICATION_ACCESS_URL: access('notification-access'),
  NOTIFICATION_SIGNING_KEY_ID: id.notification, NOTIFICATION_SIGNING_KEY: pem(notification.privateKey), NOTIFICATION_SNAPSHOT_KEY: randomBytes(32).toString('base64'),
});
write(files['tutor-service'], {
  TUTOR_CORS_ORIGIN: origin, TUTOR_CLERK_PUBLISHABLE_KEY: publishable, TUTOR_CLERK_SECRET_KEY: secret,
  TUTOR_ACCESS_URL: access('tutor-access'), TUTOR_SIGNING_KEY_ID: id.tutor, TUTOR_SIGNING_KEY: pem(tutor.privateKey),
  LLM_PROVIDER: 'gemini', LLM_MODEL: 'FILL_IN_model', LLM_API_KEY: 'FILL_IN_gemini_key', TUTOR_DAILY_LIMIT: '30',
});
write(files['next-app'], {
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: publishable, CLERK_SECRET_KEY: secret, NEXT_PUBLIC_CLERK_SIGN_IN_URL: '/sign-in', NEXT_PUBLIC_CLERK_SIGN_UP_URL: '/sign-up',
  NEXT_PUBLIC_CLERK_SIGN_IN_FORCE_REDIRECT_URL: '/', NEXT_PUBLIC_CLERK_SIGN_UP_FORCE_REDIRECT_URL: '/', NEXT_PUBLIC_CLERK_AFTER_SIGN_OUT_URL: '/sign-in',
  ARCHLOOM_CANVAS_DOCUMENT: '1', ARCHLOOM_CANVAS_V2_ROLLOUT: 'enabled',
});
console.log(`Written: ${[...Object.values(files), cleanup].join(', ')}. Fill in every FILL_IN before building.`);
