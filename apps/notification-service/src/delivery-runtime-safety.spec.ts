jest.mock('./config', () => ({ loadRuntimeConfig: jest.fn() }));
const transport = { verify: jest.fn(), sendMail: jest.fn(), close: jest.fn() };
jest.mock('nodemailer', () => ({ createTransport: () => transport }));

import { loadRuntimeConfig } from './config';

const originalEnv = process.env;
const originalExitCode = process.exitCode;
const smtp = {ARCHLOOM_NOTIFICATION_MODE:'local-development',NOTIFICATION_DELIVERY_MODE:'smtp',NOTIFICATION_SMTP_HOST:'smtp.example.invalid',NOTIFICATION_SMTP_PORT:'465',NOTIFICATION_SMTP_USER:'synthetic',NOTIFICATION_SMTP_PASSWORD:'synthetic',NOTIFICATION_SMTP_SENDER:'sender@example.invalid',NOTIFICATION_APP_ORIGIN:'https://app.example.invalid'};

afterEach(() => {
  process.env = originalEnv;
  process.exitCode = originalExitCode;
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

it.each([
  ['missing SMTP configuration', {...smtp, NOTIFICATION_SMTP_PASSWORD:''}],
  ['SMTP outside local development', {...smtp, ARCHLOOM_NOTIFICATION_MODE:undefined, RUN_DATABASE_TESTS:'1'}],
])('fails closed before connecting on %s', async (_label, env) => {
  process.env = env as NodeJS.ProcessEnv;
  const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  jest.isolateModules(() => { require('./delivery-runtime'); });
  await new Promise<void>(resolve => setImmediate(resolve));
  expect(error).toHaveBeenCalledWith('DELIVERY_START_FAILED');
  expect(transport.verify).not.toHaveBeenCalled();
  expect(transport.sendMail).not.toHaveBeenCalled();
  expect(loadRuntimeConfig).not.toHaveBeenCalled();
  expect(process.exitCode).toBe(1);
});

it('continues starting when the SMTP server is down', async () => {
  transport.verify.mockRejectedValue(new Error('down'));
  jest.mocked(loadRuntimeConfig).mockImplementation(() => { throw new Error('REACHED_DATABASE_STEP'); });
  jest.spyOn(global, 'fetch').mockResolvedValue(new Response());
  process.env = smtp as NodeJS.ProcessEnv;
  const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  let loaded: typeof loadRuntimeConfig | undefined;
  jest.isolateModules(() => { loaded = require('./config').loadRuntimeConfig; require('./delivery-runtime'); });
  await new Promise(resolve => setTimeout(resolve, 50));
  expect(error).toHaveBeenCalledWith('SMTP_LOGIN_FAILED');
  expect(loaded).toHaveBeenCalledTimes(1);
  expect(transport.sendMail).not.toHaveBeenCalled();
});
