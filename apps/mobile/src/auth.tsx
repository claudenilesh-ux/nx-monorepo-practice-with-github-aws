// Clerk sign-in with an email code (spec 07 A6: custom flow, no OAuth or navigation packages). Development test
// identities (+clerk_test) take Clerk's documented test code; real addresses get a real code from Clerk.
// V3.01 LI-4: the UI-23 Clear Glass sign-in (mock 20a) on the UI-22 layout: brand, display title, one-line subtitle,
// email field and a black Continue pill on the still ground; the code is six cells over one real input and is
// checked on the sixth digit (no Verify button). Google is not offered here: this flow has no OAuth (UI-22 row 10,
// email only: no divider).
// 03A O14: one flow signs in or creates the account, as on the web (passwordless-sign-in.tsx).
import { useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View, type TextInputInstance } from "react-native";
import { useSignIn, useSignUp } from "@clerk/expo";
import { tokens } from "@nx-learning/design-tokens";
import { haptic } from "./haptics.ts";
import { Ground } from "./living.tsx";
import { C, themed } from "./theme.ts";
import { Glass, Icon, Mark, Tap } from "./ui.tsx";

const message = (e: { message?: string; longMessage?: string } | null | undefined) => e?.longMessage ?? e?.message ?? "Sign-in failed. Try again.";

// Clerk reports "no account yet" as an error, not as a sign-in status
const needsSignUp = (e: unknown) => { const x = e as { code?: string; errors?: { code?: string }[] } | null; return (x?.errors?.[0]?.code ?? x?.code) === "sign_up_if_missing_transfer"; };

export default function SignIn() {
  const { signIn } = useSignIn();
  const { signUp } = useSignUp();
  const [email, setEmail] = useState(""), [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email"), [busy, setBusy] = useState(false), [error, setError] = useState<string>();
  const cells = useRef<TextInputInstance>(null);
  const run = async (work: () => Promise<{ error: unknown } | void>) => {
    setBusy(true); setError(undefined);
    let failed = false;
    try { const r = await work(); if (r && r.error) { failed = true; setError(message(r.error as never)); } } catch (e) { failed = true; setError(message(e as never)); } finally { setBusy(false); }
    return !failed;
  };
  const send = () => { haptic("signin.continue"); void run(async () => { const c = await signIn.create({ identifier: email.trim(), signUpIfMissing: true }); if (c.error) return c; const r = await signIn.emailCode.sendCode(); if (!r.error) setStep("code"); return r; }); };
  const verify = (typed: string) => void run(async () => {
    const r = await signIn.emailCode.verifyCode({ code: typed.trim() });
    if (needsSignUp(r.error)) { // the code was right but no account exists yet: the same verification creates it, no second email
      const up = await signUp.create({ transfer: true });
      if (up.error) return up;
      if (signUp.status !== "complete") return { error: { message: "Your account could not be created. Try again." } };
      return signUp.finalize();
    }
    if (r.error) return r;
    if (signIn.status !== "complete") return { error: { message: `This account needs another step (${signIn.status}); finish it on the web first.` } };
    return signIn.finalize();
  }).then((ok) => haptic(ok ? "signin.sessionCreated" : "signin.codeRejected"));
  // one real input behind the six cells: typing, paste and iOS code AutoFill all land here; the sixth digit checks it
  const type = (v: string) => { const d = v.replace(/\D/g, "").slice(0, 6); setCode(d); if (error) setError(undefined); if (d.length === 6 && !busy) verify(d); };
  return (
    <KeyboardAvoidingView style={s.page} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Ground />
      <View style={s.column}>
        <View style={s.brand}><Mark size={28} /><Text style={s.brandText}>ARCHLOOM</Text></View>
        {step === "email" ? <>
          <Text style={s.display} accessibilityRole="header">Pick up{"\n"}<Text style={s.strong}>the thread.</Text></Text>
          <Text style={s.sub}>Sign in or create an account. No password needed.</Text>
          <Glass small radius={26} style={s.field}>
            <TextInput style={s.input} value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="emailAddress" autoComplete="email"
              placeholder="you@example.com" placeholderTextColor={C.muted} accessibilityLabel="Email address" returnKeyType="send" onSubmitEditing={send} />
          </Glass>
          <Tap label="Continue" disabled={busy || !email.trim()} style={s.action} onPress={send}>
            {busy ? <ActivityIndicator color={C.onAction} /> : <><Text style={s.actionText}>Continue</Text><View style={s.arrow}><Icon name="arrow" size={16} color={C.onAction} width={2} /></View></>}
          </Tap>
        </> : <>
          <Text style={s.title} accessibilityRole="header">Check your email</Text>
          <Text style={s.sub}>We sent a 6-digit code to <Text style={s.email}>{email.trim()}</Text>.</Text>
          <Tap label="Verification code" style={s.cells} onPress={() => cells.current?.focus()}>
            {Array.from({ length: 6 }, (_, i) => (
              <View key={i} style={[s.cell, i === Math.min(code.length, 5) && !busy && s.cellOn, !!error && s.cellError]}>
                <Text style={s.digit}>{code[i] ?? ""}</Text>
              </View>
            ))}
            <TextInput ref={cells} style={s.hidden} value={code} onChangeText={type} keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" autoFocus maxLength={6} editable={!busy} accessibilityLabel="Verification code" caretHidden />
          </Tap>
          {/* always reserved, so nothing jumps; the live region */}
          <Text style={[s.status, !!error && { color: C.error }]} accessibilityLiveRegion="polite" accessibilityRole={error ? "alert" : "text"}>{error ?? (busy ? "Verifying…" : " ")}</Text>
          <Tap label="Change email" style={s.link} onPress={() => { setStep("email"); setCode(""); setError(undefined); }}><Text style={s.linkText}>Change email</Text></Tap>
        </>}
        {step === "email" && error && <Text style={[s.status, { color: C.error }]} accessibilityRole="alert">{error}</Text>}
      </View>
    </KeyboardAvoidingView>
  );
}

const D = tokens.type.display;
const s = themed(() => StyleSheet.create({
  page: { flex: 1, justifyContent: "flex-end", backgroundColor: C.base },
  column: { paddingHorizontal: 24, paddingBottom: 48, gap: 14 },
  brand: { flexDirection: "row", alignItems: "center", gap: 10 },
  brandText: { color: C.text, fontSize: 14, fontWeight: "700", letterSpacing: 2.4 },
  display: { color: C.display, fontSize: D.size, lineHeight: D.size * 1.05, fontWeight: "300", letterSpacing: D.tracking * D.size },
  strong: { color: C.text, fontWeight: "700" },
  title: { color: C.text, fontSize: 30, fontWeight: "600", letterSpacing: -0.6 },
  sub: { color: C.muted, fontSize: 16, lineHeight: 23 },
  email: { color: C.text, fontWeight: "600" },
  field: { marginTop: 10 },
  input: { minHeight: 52, paddingHorizontal: 20, fontSize: 17, color: C.text },
  action: { flexDirection: "row", gap: 12, minHeight: 52, borderRadius: 26, backgroundColor: C.action },
  actionText: { color: C.onAction, fontSize: 17, fontWeight: "600" },
  arrow: { width: 28, height: 28, borderRadius: 14, backgroundColor: "rgba(255,255,255,0.16)", alignItems: "center", justifyContent: "center" },
  cells: { flexDirection: "row", gap: 8, justifyContent: "flex-start", marginTop: 6 },
  cell: { flex: 1, height: 56, borderRadius: 14, borderWidth: 1, borderColor: C.control, backgroundColor: C.glassSmall, alignItems: "center", justifyContent: "center" },
  cellOn: { borderColor: C.learning, borderWidth: 2 },
  cellError: { borderColor: C.error, backgroundColor: C.errorSoft },
  digit: { color: C.text, fontSize: 24, fontWeight: "600", fontVariant: ["tabular-nums"] },
  hidden: { position: "absolute", opacity: 0, width: 1, height: 1 },
  status: { color: C.muted, fontSize: 14, minHeight: 20 },
  link: { alignSelf: "flex-start", paddingHorizontal: 2 },
  linkText: { color: C.learning, fontSize: 15, fontWeight: "600" },
}));
