import { LitElement, html, css } from 'lit';

/**
 * UI-25 segmented control: a track around the caller's own `<button aria-pressed>` children. The caller owns state and
 * clicks (so frameworks keep their markup and tests); this element owns the look, the group role and arrow-key movement. Name it with `aria-label` on the element.
 */
export class UicSegmented extends LitElement {
  // !important on the font: a page's `button { font: inherit }` reset otherwise beats ::slotted (outer styles win).
  static override styles = css`
    :host{display:inline-flex;align-items:center;gap:2px;box-sizing:border-box;padding:var(--segmented-padding,3px);border-radius:var(--segmented-radius,var(--radius-lg));background:var(--segmented-track,var(--bg-hover))}
    ::slotted(button){min-height:var(--segmented-height,32px);min-width:var(--segmented-min-width,auto);padding:0 var(--space-3);border:0;border-radius:var(--radius-md);background:transparent;color:var(--text-muted);font-family:inherit;font-size:var(--segmented-font-size,13px) !important;white-space:nowrap;cursor:pointer}
    ::slotted(button:hover:not(:disabled)){color:var(--text-primary)}
    ::slotted(button[aria-pressed="true"]){background:var(--segmented-selected,var(--bg-surface));color:var(--text-primary);font-weight:700 !important;box-shadow:var(--glass-highlight,none),0 1px 2px color-mix(in srgb,var(--text-primary) 12%,transparent)}
    ::slotted(button:disabled){opacity:.45;cursor:default}
    ::slotted(button:focus-visible){outline:var(--focus-ring-width,2px) solid var(--focus-ring);outline-offset:var(--focus-ring-offset,-2px)}
    @media (pointer:coarse),(max-width:767px){::slotted(button){min-height:var(--touch-target,44px);min-width:var(--touch-target,44px)}}
  `;
  override connectedCallback() {
    super.connectedCallback();
    this.setAttribute('role', 'group');
    this.addEventListener('keydown', this.key);
  }
  override disconnectedCallback() { this.removeEventListener('keydown', this.key); super.disconnectedCallback(); }

  private key = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    const buttons = [...this.querySelectorAll<HTMLButtonElement>(':scope > button')].filter(button => !button.disabled);
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    event.preventDefault();
    buttons[(at + step + buttons.length) % buttons.length].focus();
  };

  protected override render() { return html`<slot></slot>`; }
}
if (typeof customElements !== 'undefined' && !customElements.get('uic-segmented')) customElements.define('uic-segmented', UicSegmented);
declare global { interface HTMLElementTagNameMap { 'uic-segmented': UicSegmented } }
