import { SignIn } from "@clerk/nextjs";
import { AuthLayout, authAppearance } from "../../_components/auth-layout/auth-layout";
export default function SignInPage() {
  return (
    <AuthLayout>
      <SignIn appearance={authAppearance} />
    </AuthLayout>
  );
}
