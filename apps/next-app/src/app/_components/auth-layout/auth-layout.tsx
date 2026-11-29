import type { ReactNode } from "react";
import "./auth-layout.scss";

export const authAppearance = {
  elements: {
    rootBox: "archloom-cl-root",
    cardBox: "archloom-cl-card-box",
    card: "archloom-cl-card",
    header: "archloom-cl-header",
    headerTitle: "archloom-cl-title",
    footer: "archloom-cl-footer",
    socialButtonsBlockButton: "archloom-cl-social",
  },
};

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="auth-layout">
      <section className="auth-card" aria-label="Account access">
        <div className="auth-brand"><span className="auth-brand-mark" aria-hidden="true" />Archloom</div>
        <p className="auth-tagline">Weave your ideas into architecture.</p>
        {children}
      </section>
    </main>
  );
}
