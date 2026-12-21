import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { ArchloomMark } from "../../ui-v2/archloom-mark";
import { V2Theme } from "../../ui-v2/theme";
import { THEME_COOKIE, readTheme } from "../../ui-v2/theme-cookie";
import "../../ui-v2/theme.scss";
import "./auth-layout.scss";

/** 03A flag (spec 01): shows Continue with Google. On in development, where the Clerk development instance has Google. */
export const googleOn = () => process.env.NEXT_PUBLIC_AUTH_GOOGLE === "on" || (process.env.NEXT_PUBLIC_AUTH_GOOGLE !== "off" && process.env.NODE_ENV === "development");

// UI-23 Clear Glass sign-in (mock 20a) on the UI-22 layout: the Flow backdrop behind (V2Theme), brand, display title,
// Google, email, one black action. Phones: no card, content low on the screen; wider screens: one glass card.
export async function AuthLayout({ children }: { children: ReactNode }) {
  const theme = readTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <V2Theme initial={theme} screen="signin">
      <main className="auth-layout">
        <section className="auth-card glass" aria-label="Account access">
          <div className="auth-brand"><ArchloomMark className="auth-brand-mark" size={28} />Archloom</div>
          {children}
        </section>
      </main>
    </V2Theme>
  );
}
