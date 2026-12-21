import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { V2Theme } from "../../ui-v2/theme";
import { THEME_COOKIE, readTheme } from "../../ui-v2/theme-cookie";
import "../../ui-v2/theme.scss";
import "./auth-layout.scss";

// UI-23 Clear Glass sign-in (porcelain ground, glass card, pill controls, black primary). The variables override the
// provider's dark theme with the V2 tokens, which resolve inside the V2 root (V2Theme) below.
export const authAppearance = {
  variables: {
    colorBackground: "transparent",
    colorNeutral: "var(--text-primary)",
    colorForeground: "var(--text-primary)",
    colorMutedForeground: "var(--text-muted)",
    colorPrimary: "var(--action-primary)",
    colorPrimaryForeground: "var(--text-on-action)",
    colorInput: "var(--bg-surface)",
    colorInputForeground: "var(--text-primary)",
    colorBorder: "var(--border-default)",
    colorDanger: "var(--state-error)",
    fontFamily: "var(--font-sans)",
    borderRadius: "var(--radius-md)",
  },
  elements: {
    rootBox: "archloom-cl-root",
    cardBox: "archloom-cl-card-box",
    card: "archloom-cl-card",
    header: "archloom-cl-header",
    headerTitle: "archloom-cl-title",
    headerSubtitle: "archloom-cl-subtitle",
    footer: "archloom-cl-footer",
    socialButtonsBlockButton: "archloom-cl-social",
    formFieldInput: "archloom-cl-input",
    formButtonPrimary: "archloom-cl-primary",
  },
};

export async function AuthLayout({ children }: { children: ReactNode }) {
  const theme = readTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <V2Theme initial={theme}>
      <main className="auth-layout">
        <section className="auth-card glass" aria-label="Account access">
          <div className="auth-brand"><span className="auth-brand-mark" aria-hidden="true" />Archloom</div>
          <p className="auth-tagline">Weave your ideas into architecture.</p>
          {children}
        </section>
      </main>
    </V2Theme>
  );
}
