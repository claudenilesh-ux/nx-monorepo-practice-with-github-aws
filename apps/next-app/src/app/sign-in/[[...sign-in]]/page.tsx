import { Suspense } from "react";
import { AuthLayout, googleOn } from "../../_components/auth-layout/auth-layout";
import { PasswordlessSignIn, SsoCallback } from "../../_components/auth-layout/passwordless-sign-in";

// 03A U1/U2: one sign-in-or-up page; /sign-in/sso-callback is the public Google return route (S2).
export default async function SignInPage({ params }: { params: Promise<{ "sign-in"?: string[] }> }) {
  const callback = (await params)["sign-in"]?.[0] === "sso-callback";
  return <AuthLayout><Suspense>{callback ? <SsoCallback /> : <PasswordlessSignIn google={googleOn()} />}</Suspense></AuthLayout>;
}
