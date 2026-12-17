import { provider, resetSpent } from './usage';

const ai = { provider: 'gemini' as const, model: 'm' };
const call = () => provider(ai, 'https://provider.invalid/x', { method: 'POST' });

describe('provider', () => {
  let sent: jest.SpyInstance;
  beforeEach(() => {
    resetSpent();
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    sent = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}'));
  });
  afterEach(() => { delete process.env.TUTOR_PROVIDER_CALLS; delete process.env.AI_PROVIDER_CALL_LIMIT; resetSpent(); jest.restoreAllMocks(); });

  it('makes no call when TUTOR_PROVIDER_CALLS=off', async () => {
    process.env.TUTOR_PROVIDER_CALLS = 'off';
    const res = await call();
    expect(res.status).toBe(503);
    expect(sent).not.toHaveBeenCalled();
  });

  it('kill switch wins over a cap that would allow calls, and blocked calls do not spend the cap', async () => {
    process.env.TUTOR_PROVIDER_CALLS = 'off';
    process.env.AI_PROVIDER_CALL_LIMIT = '1';
    for (let i = 0; i < 3; i++) expect((await call()).status).toBe(503);
    expect(sent).not.toHaveBeenCalled();
    delete process.env.TUTOR_PROVIDER_CALLS;
    await call(); // the cap of 1 is still whole
    expect(sent).toHaveBeenCalledTimes(1);
    await expect(call()).rejects.toThrow('AI provider call limit reached');
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it('kill switch wins over a cap of 0 (503, not the limit error)', async () => {
    process.env.TUTOR_PROVIDER_CALLS = 'off';
    process.env.AI_PROVIDER_CALL_LIMIT = '0';
    expect((await call()).status).toBe(503);
    expect(sent).not.toHaveBeenCalled();
  });

  it.each(['0', 'three', '-1', '1.5'])('AI_PROVIDER_CALL_LIMIT=%s alone makes no call', async (v) => {
    process.env.AI_PROVIDER_CALL_LIMIT = v;
    await expect(call()).rejects.toThrow('AI provider call limit reached');
    expect(sent).not.toHaveBeenCalled();
  });

  it('a switch value other than off leaves the cap in charge', async () => {
    process.env.TUTOR_PROVIDER_CALLS = 'on';
    process.env.AI_PROVIDER_CALL_LIMIT = '0';
    await expect(call()).rejects.toThrow('AI provider call limit reached');
    expect(sent).not.toHaveBeenCalled();
  });
});
