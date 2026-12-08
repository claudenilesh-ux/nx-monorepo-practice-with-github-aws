import { NO_KEY, refusal } from './key';

// G2-A A6: provider bad-key answers, as observed live on 2026-12-08 (invalid key, no real key used)
describe('refusal', () => {
  it('maps Gemini 400 "Please pass a valid API key" to not connected', () => {
    expect(refusal(400, 'Please pass a valid API key')).toBe(NO_KEY);
  });

  it('maps Groq 401 to not connected', () => {
    expect(refusal(401, 'Invalid API Key')).toBe(NO_KEY);
  });

  it('leaves other 400s alone', () => {
    expect(refusal(400, 'Invalid JSON payload received.')).toBeUndefined();
  });

  it('keeps 429 handling', () => {
    expect(refusal(429, 'Rate limit reached. Please try again in 2m10s.')).toMatch(/Try again in 3 minutes/);
  });
});
