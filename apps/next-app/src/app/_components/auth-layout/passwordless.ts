// 03A U1/U2 (UI-22, spec 03): the pure parts of the passwordless flow, so they are tested without Clerk.

/** O1: trimmed, at most 254 characters, a basic shape check before any request. */
export function emailProblem(raw: string): string | null {
  const v = raw.trim();
  return v.length > 0 && v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? null : 'Enter a valid email address.';
}

/** O3: digits only (paste strips the rest), at most six. */
export const codeDigits = (raw: string) => raw.replace(/\D/g, '').slice(0, 6);

/** O10, D-B11: the resend cooldown, computed from timestamps so it is right after the tab sleeps (O21). */
export const RESEND_MS = 30_000;
export const cooldownLeft = (sentAt: number, now: number) => Math.max(0, Math.ceil((sentAt + RESEND_MS - now) / 1000));
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export type CodeError = 'invalid' | 'expired' | 'attempts' | 'rate' | 'network' | 'other';
/** Error copy (UI-22 §Copy). The copy never says whether an account exists (O14). */
export const ERROR_COPY: Record<CodeError, string> = {
  invalid: 'That code is incorrect. Check the latest email and try again.',
  expired: 'This code has expired.',
  attempts: 'Too many attempts. Send a new code.',
  rate: 'Please wait a moment before requesting another code.',
  network: "We couldn't reach the sign-in service. Check your connection and try again.",
  other: 'Sign-in did not finish. Try again.',
};

type ClerkLike = { code?: string; errors?: { code?: string }[]; message?: string } | null | undefined;
/** Maps a Clerk error (by code only, O15: never the message, the email or the code) to the UI-22 state. */
export function classify(error: ClerkLike): CodeError {
  const code = error?.errors?.[0]?.code ?? error?.code ?? ''; // API errors carry the specific code in errors[0]
  if (code === 'form_code_incorrect' || code === 'form_param_format_invalid') return 'invalid';
  if (code === 'verification_expired') return 'expired';
  if (code === 'verification_failed' || code === 'too_many_attempts') return 'attempts';
  if (code === 'too_many_requests') return 'rate';
  if (!code && /fetch|network|failed to/i.test(error?.message ?? '')) return 'network';
  return 'other';
}

/** O14: the code was right but no account exists yet. Clerk reports this as an error, not as a sign-in status. */
export const needsSignUp = (error: ClerkLike) => (error?.errors?.[0]?.code ?? error?.code) === 'sign_up_if_missing_transfer';

/** S2: a redirect_url is followed only when it is a same-origin path; anything else lands on the workspace (D-B8). */
export function landing(redirect: string | null | undefined, origin: string): string {
  if (!redirect) return '/';
  try {
    const url = new URL(redirect, origin);
    return url.origin === origin && !url.pathname.startsWith('/sign-') ? `${url.pathname}${url.search}${url.hash}` : '/';
  } catch { return '/'; }
}
