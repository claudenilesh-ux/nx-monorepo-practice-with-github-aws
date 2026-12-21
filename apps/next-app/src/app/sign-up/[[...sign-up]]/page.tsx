import { Suspense } from "react";
import { AuthLayout, googleOn } from "../../_components/auth-layout/auth-layout";
import { PasswordlessSignIn } from "../../_components/auth-layout/passwordless-sign-in";

// 03A O14: sign-in and registration are one flow; /sign-up shows the same screen.
export default function SignUpPage() {
  return <AuthLayout><Suspense><PasswordlessSignIn google={googleOn()} /></Suspense></AuthLayout>;
}
