import { provider } from './usage';

describe('provider', () => {
  afterEach(() => { delete process.env.TUTOR_PROVIDER_CALLS; jest.restoreAllMocks(); });

  it('makes no call when TUTOR_PROVIDER_CALLS=off', async () => {
    process.env.TUTOR_PROVIDER_CALLS = 'off';
    const sent = jest.spyOn(globalThis, 'fetch');
    const res = await provider({ provider: 'gemini', model: 'm' }, 'https://provider.invalid/x', { method: 'POST' });
    expect(res.status).toBe(503);
    expect(sent).not.toHaveBeenCalled();
  });
});
