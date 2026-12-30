import { ERROR_COPY, classify, clock, codeDigits, cooldownLeft, emailProblem, landing, needsSignUp } from '../src/app/_components/auth-layout/passwordless';

// 03A U1/U2 pure rules: O1 email shape, O3 digits, O10 cooldown, O8/O9/O12 error mapping by code only, S2 landing.
describe('passwordless sign-in rules', () => {
  it('O1: checks the email shape before any request', () => {
    expect(emailProblem(' mira.chen+clerk_test@example.com ')).toBeNull();
    for (const bad of ['', 'mira', 'mira@', 'a b@c.d', `${'a'.repeat(250)}@x.io`]) expect(emailProblem(bad)).toBe('Enter a valid email address.');
  });
  it('O3: keeps digits only, at most six', () => {
    expect(codeDigits('42 42-42x9')).toBe('424242');
    expect(codeDigits('abc')).toBe('');
  });
  it('O10: counts the 30 s cooldown from the send time', () => {
    expect(cooldownLeft(1000, 1000)).toBe(30);
    expect(cooldownLeft(1000, 7000)).toBe(24);
    expect(cooldownLeft(1000, 31_000)).toBe(0);
    expect(clock(24)).toBe('0:24');
  });
  it('maps Clerk errors by code to the UI-22 states', () => {
    expect(classify({ code: 'form_code_incorrect' })).toBe('invalid');
    expect(classify({ errors: [{ code: 'verification_expired' }] })).toBe('expired');
    expect(classify({ code: 'verification_failed' })).toBe('attempts');
    expect(classify({ code: 'too_many_requests' })).toBe('rate');
    expect(classify(new TypeError('Failed to fetch'))).toBe('network');
    expect(classify({ code: 'something_else' })).toBe('other');
    expect(ERROR_COPY.invalid).toBe('That code is incorrect. Check the latest email and try again.');
  });
  it('O14: tells "no account yet" apart from a real error', () => {
    expect(needsSignUp({ errors: [{ code: 'sign_up_if_missing_transfer' }] })).toBe(true);
    expect(needsSignUp({ code: 'sign_up_if_missing_transfer' })).toBe(true);
    for (const e of [null, undefined, {}, { code: 'form_code_incorrect' }, new TypeError('Failed to fetch')]) expect(needsSignUp(e as never)).toBe(false);
  });
  it('S2: follows only same-origin redirect paths', () => {
    const o = 'http://localhost:3000';
    expect(landing(null, o)).toBe('/');
    expect(landing('/p/abc?x=1', o)).toBe('/p/abc?x=1');
    expect(landing('http://localhost:3000/p/abc', o)).toBe('/p/abc');
    expect(landing('https://evil.example/p', o)).toBe('/');
    expect(landing('//evil.example/p', o)).toBe('/');
    expect(landing('/sign-in', o)).toBe('/');
  });
});
