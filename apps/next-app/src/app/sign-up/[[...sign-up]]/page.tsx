import { SignUp } from "@clerk/nextjs";
import { AuthLayout, authAppearance } from "../../_components/auth-layout/auth-layout";
export default function SignUpPage() {
  return (
    <AuthLayout>
      <SignUp appearance={authAppearance} />
    </AuthLayout>
  );
}
