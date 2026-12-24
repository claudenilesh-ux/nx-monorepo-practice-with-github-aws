"use client";
// 03A U1 + U2 on the web (UI-22 layout, states and copy; UI-23 Clear Glass look): one sign-in-or-up flow with Google
// or an email code. Clerk's custom-flow API only (spec 01 principle 3); no password UI; Clerk configuration untouched.
import { HandleSSOCallback, useSignIn, useSignUp } from "@clerk/nextjs";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ERROR_COPY, classify, clock, codeDigits, cooldownLeft, emailProblem, landing, needsSignUp, type CodeError } from "./passwordless";

type Step = "email" | "code";
type Navigate = Parameters<import("@clerk/shared/types").SetActiveNavigate>[0];

function useGo() {
  const router = useRouter(), params = useSearchParams();
  const target = () => landing(params.get("redirect_url"), window.location.origin);
  const go = ({ decorateUrl }: Navigate) => { const to = decorateUrl(target()); if (to.startsWith("http")) window.location.href = to; else router.replace(to); };
  return { target, go };
}

const Google = () => <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>;
const Arrow = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>;

export function PasswordlessSignIn({ google }: { google: boolean }) {
  const { signIn } = useSignIn();
  const { signUp } = useSignUp();
  const { target, go } = useGo();
  const params = useSearchParams();
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState<{ kind: CodeError | "email" | "social"; text: string } | null>(null);
  const [sentAt, setSentAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  // O5/O18/O20/O23: every send starts a generation; a response from an older one is ignored and never finalizes
  const generation = useRef(0);
  const inFlight = useRef<{ key: string; p: Promise<void> } | null>(null);
  const codeInput = useRef<HTMLInputElement>(null);

  useEffect(() => { if (params.get("sso") === "failed") setError({ kind: "social", text: "Google sign-in didn't finish. Try again, or continue with your email." }); }, [params]);
  // O10: the countdown reads timestamps; the interval only repaints it
  const left = cooldownLeft(sentAt, now);
  useEffect(() => { if (step !== "code" || !left) return; const id = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(id); }, [step, left]);
  // O12: after 10 s in flight
  useEffect(() => { if (!busy) { setSlow(false); return; } const id = setTimeout(() => setSlow(true), 10_000); return () => clearTimeout(id); }, [busy]);
  useEffect(() => { if (step === "code") codeInput.current?.focus(); }, [step]);

  const send = async (fresh: boolean) => {
    const problem = emailProblem(email);
    if (problem) { setError({ kind: "email", text: problem }); return; }
    if (busy) return; // O2: one send per press
    const gen = ++generation.current;
    setBusy(true); setError(null);
    try {
      if (fresh) {
        const created = await signIn.create({ identifier: email.trim(), signUpIfMissing: true });
        if (gen !== generation.current) return;
        if (created.error) { const k = classify(created.error); setError({ kind: k, text: ERROR_COPY[k] }); return; }
      }
      const r = await signIn.emailCode.sendCode();
      if (gen !== generation.current) return;
      if (r.error) { const k = classify(r.error); setError({ kind: k, text: ERROR_COPY[k] }); return; }
      setCode(""); setSentAt(Date.now()); setNow(Date.now()); setStep("code");
    } catch (e) {
      if (gen === generation.current) { const k = classify(e as never); setError({ kind: k, text: ERROR_COPY[k] }); }
    } finally { if (gen === generation.current) setBusy(false); }
  };

  // O4/O5/O18/O19: one verify per generation and code; the field is read-only while it runs and released whatever happens
  const verify = (value: string) => {
    if (value.length !== 6) return;
    const gen = generation.current, key = `${gen}:${value}`;
    if (inFlight.current?.key === key) return inFlight.current.p;
    const p = (async () => {
      setBusy(true); setError(null);
      try {
        const r = await signIn.emailCode.verifyCode({ code: value });
        if (gen !== generation.current) return; // O23: an abandoned attempt never activates a session
        const missing = needsSignUp(r.error);
        if (r.error && !missing) {
          const k = classify(r.error);
          setError({ kind: k, text: ERROR_COPY[k] });
          if (k !== "network") { setCode(""); codeInput.current?.focus(); } // O8/O19: definitive answers clear the field
          return;
        }
        if (signIn.status === "complete" && signIn.createdSessionId) { await signIn.finalize({ navigate: go }); return; }
        if (missing || signIn.isTransferable) { // O14: no account yet: the same verification becomes the sign-up, no second email
          const up = await signUp.create({ transfer: true });
          if (gen !== generation.current) return;
          if (!up.error && signUp.status === "complete" && signUp.createdSessionId) { await signUp.finalize({ navigate: go }); return; }
          const k = classify(up.error); setError({ kind: k, text: ERROR_COPY[k] }); return;
        }
        // O13: a second factor is never skipped. The instance has none enabled; finish it in Clerk's own flow.
        setError({ kind: "other", text: "This account needs another sign-in step. Use another account or contact support." });
      } catch (e) {
        if (gen === generation.current) { const k = classify(e as never); setError({ kind: k, text: ERROR_COPY[k] }); }
      } finally { if (inFlight.current?.key === key) inFlight.current = null; if (gen === generation.current) setBusy(false); }
    })();
    inFlight.current = { key, p };
    return p;
  };

  const type = (raw: string) => { const v = codeDigits(raw); setCode(v); if (v.length === 6) void verify(v); };
  const changeEmail = () => { generation.current++; inFlight.current = null; setCode(""); setError(null); setBusy(false); setStep("email"); };
  const sso = async () => {
    setError(null);
    const r = await signIn.sso({ strategy: "oauth_google", redirectUrl: target(), redirectCallbackUrl: "/sign-in/sso-callback" });
    if (r.error) setError({ kind: "social", text: "Google sign-in didn't finish. Try again, or continue with your email." });
  };
  const onSubmit = (e: FormEvent) => { e.preventDefault(); if (step === "email") void send(true); else void verify(code); };
  const needsNew = error?.kind === "expired" || error?.kind === "attempts";
  const status = busy && step === "code" ? (slow ? "Still working…" : "Verifying…") : error && step === "code" ? error.text : "";

  return <form className="pl-form" onSubmit={onSubmit} noValidate>
    {step === "email" ? <>
      <h1 className="pl-title"><span>Pick up</span> <b>the thread.</b></h1>
      <p className="pl-sub">Sign in or create your account. No password needed.</p>
      {google && <>
        <button type="button" className="pl-provider" onClick={() => void sso()}><Google />Continue with Google</button>
        <div className="pl-or" role="separator"><span>or</span></div>
      </>}
      <label className="pl-label" htmlFor="pl-email">Email address</label>
      <input id="pl-email" className="pl-field" type="email" inputMode="email" autoComplete="email" placeholder="you@example.com" maxLength={254} value={email}
        aria-invalid={error?.kind === "email" || undefined} aria-describedby={error ? "pl-error" : undefined} onChange={(e) => { setEmail(e.target.value); if (error?.kind === "email") setError(null); }} />
      <button type="submit" className="pl-primary" disabled={busy}>{busy ? (slow ? "Still working…" : "Sending…") : "Continue"}<span className="pl-primary-icon"><Arrow /></span></button>
      {error && <p id="pl-error" className="pl-error" role="alert">{error.text}</p>}
    </> : <>
      <h1 className="pl-title"><span>Check your</span> <b>email.</b></h1>
      <p className="pl-sub pl-wrap">We sent a 6-digit code to <strong>{email.trim()}</strong>.</p>
      <div className={`pl-code${error && !busy && error.kind !== "network" ? " is-error" : ""}`}>
        <input ref={codeInput} className="pl-code-input" aria-label="6-digit code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" maxLength={6}
          value={code} readOnly={busy} aria-describedby="pl-status" onChange={(e) => type(e.target.value)} />
        <div className="pl-cells" aria-hidden="true">{Array.from({ length: 6 }, (_, i) => <span key={i} className={`pl-cell${i === Math.min(code.length, 5) ? " is-active" : ""}`}>{code[i] ?? ""}</span>)}</div>
      </div>
      <p id="pl-status" className={`pl-status${error && !busy ? " is-error" : ""}`} role="status" aria-live="polite">{status}</p>
      {needsNew ? <button type="button" className="pl-ghost" disabled={busy} onClick={() => void send(false)}>Send a new code</button>
        : <p className="pl-resend">{left ? `Resend code in ${clock(left)}` : <>Didn&apos;t get it? <button type="button" className="pl-link" disabled={busy} onClick={() => void send(false)}>Resend code</button></>}</p>}
      {error?.kind === "network" && code.length === 6 && <button type="button" className="pl-ghost" onClick={() => void verify(code)}>Retry</button>}
      <button type="button" className="pl-link pl-change" onClick={changeEmail}>Change email</button>
    </>}
  </form>;
}

/** S2: the public SSO return route (/sign-in/sso-callback); finalizes and lands like the email path (D-B8). */
export function SsoCallback() {
  const { go } = useGo();
  const router = useRouter();
  return <p className="pl-sub" role="status">Signing you in…<HandleSSOCallback navigateToApp={go} navigateToSignIn={() => router.replace("/sign-in?sso=failed")} navigateToSignUp={() => router.replace("/sign-in?sso=failed")} /></p>;
}
