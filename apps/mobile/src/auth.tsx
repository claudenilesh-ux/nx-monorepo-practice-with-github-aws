// Clerk sign-in with an email code (spec 07 A6: custom flow, no OAuth or navigation packages). Development test
// identities (+clerk_test) take Clerk's documented test code; real addresses get a real code from Clerk.
import { useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View } from "react-native";
import { useSignIn } from "@clerk/expo";
import { C, themed } from "./theme.ts";
import { Tap } from "./ui.tsx";

const message = (e: { message?: string; longMessage?: string } | null | undefined) => e?.longMessage ?? e?.message ?? "Sign-in failed. Try again.";

export default function SignIn() {
  const { signIn } = useSignIn();
  const [email, setEmail] = useState(""), [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email"), [busy, setBusy] = useState(false), [error, setError] = useState<string>();
  const run = async (work: () => Promise<{ error: unknown } | void>) => {
    setBusy(true); setError(undefined);
    try { const r = await work(); if (r && r.error) setError(message(r.error as never)); } catch (e) { setError(message(e as never)); } finally { setBusy(false); }
  };
  const send = () => run(async () => { const r = await signIn.emailCode.sendCode({ emailAddress: email.trim() }); if (!r.error) setStep("code"); return r; });
  const verify = () => run(async () => {
    const r = await signIn.emailCode.verifyCode({ code: code.trim() });
    if (r.error) return r;
    if (signIn.status !== "complete") return { error: { message: `This account needs another step (${signIn.status}); finish it on the web first.` } };
    return signIn.finalize();
  });
  return (
    <KeyboardAvoidingView style={s.page} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={s.card}>
        <Text style={s.title} accessibilityRole="header">Sign in to Archloom</Text>
        {step === "email" ? <>
          <Text style={s.label}>Email</Text>
          <TextInput style={s.input} value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="emailAddress" placeholder="you@example.com" placeholderTextColor={C.muted} accessibilityLabel="Email" returnKeyType="send" onSubmitEditing={send} />
          <Tap label="Send code" disabled={busy || !email.trim()} style={s.button} onPress={send}><Text style={s.buttonText}>Send code</Text></Tap>
        </> : <>
          <Text style={s.label}>Code sent to {email.trim()}</Text>
          <TextInput style={s.input} value={code} onChangeText={setCode} keyboardType="number-pad" textContentType="oneTimeCode" placeholder="6-digit code" placeholderTextColor={C.muted} accessibilityLabel="Verification code" returnKeyType="done" onSubmitEditing={verify} />
          <Tap label="Verify" disabled={busy || code.trim().length < 6} style={s.button} onPress={verify}><Text style={s.buttonText}>Verify</Text></Tap>
          <Tap label="Use another email" style={s.link} onPress={() => { setStep("email"); setCode(""); setError(undefined); }}><Text style={s.linkText}>Use another email</Text></Tap>
        </>}
        {busy && <ActivityIndicator style={{ marginTop: 12 }} />}
        {error && <Text style={s.error} accessibilityRole="alert">{error}</Text>}
      </View>
    </KeyboardAvoidingView>
  );
}

const s = themed(() => StyleSheet.create({
  page: { flex: 1, justifyContent: "center", padding: 24, backgroundColor: C.base },
  card: { backgroundColor: C.surface, borderRadius: 24, padding: 24, borderWidth: 1, borderColor: C.border, gap: 8 },
  title: { fontSize: 24, fontWeight: "700", color: C.text, marginBottom: 8 },
  label: { fontSize: 14, color: C.muted },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 17, color: C.text, backgroundColor: C.base },
  button: { marginTop: 8, backgroundColor: C.inverse, borderRadius: 14, paddingVertical: 14, alignItems: "center" },
  buttonText: { color: C.onInverse, fontSize: 17, fontWeight: "600" },
  link: { alignItems: "center", paddingVertical: 10 },
  linkText: { color: C.learning, fontSize: 15 },
  error: { color: C.error, marginTop: 8 },
}));
