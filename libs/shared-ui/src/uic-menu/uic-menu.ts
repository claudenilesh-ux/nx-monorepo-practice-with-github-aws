import { LitElement, html, css } from 'lit';

/**
 * UI-25 menu surface: the caller's own `<button role="menuitem">` children (plus optional `<hr>` separators and extra
 * content such as a small form or a note) on a solid popover. This element owns the look, `role="menu"`, arrow/Home/End
 * movement between enabled items and Escape (`uic-close`). The caller opens, places and closes it. Name it with
 * `aria-label`; mark a destructive item with `data-variant="danger"`.
 */
export class UicMenu extends LitElement {
  static override styles = css`
    :host{display:flex;flex-direction:column;gap:2px;box-sizing:border-box;min-width:var(--menu-width,232px);padding:6px;border:var(--border-width,1px) solid var(--border-default);border-radius:var(--radius-lg);background:var(--bg-surface);color:var(--text-primary);box-shadow:var(--glass-shadow,0 12px 32px color-mix(in srgb,var(--text-primary) 18%,transparent))}
    ::slotted(button){display:flex;align-items:center;gap:var(--space-2);width:100%;min-height:36px;padding:0 var(--space-3);border:0;border-radius:var(--radius-md);background:transparent;color:var(--text-primary);font-family:inherit;font-size:14px !important;text-align:left;cursor:pointer}
    ::slotted(button:hover:not(:disabled)),::slotted(button:focus-visible){background:var(--bg-hover)}
    ::slotted(button:focus-visible){outline:var(--focus-ring-width,2px) solid var(--focus-ring);outline-offset:-2px}
    ::slotted(button:disabled){color:var(--text-faint,var(--text-muted));cursor:default}
    ::slotted([data-variant="danger"]){color:var(--state-error)}
    ::slotted(hr){width:calc(100% - 2 * var(--space-2));margin:4px auto;border:0;border-top:var(--border-width,1px) solid var(--border-default)}
    @media (pointer:coarse),(max-width:767px){::slotted(button){min-height:var(--touch-target,44px)}}
  `;

  override connectedCallback() {
    super.connectedCallback();
    this.setAttribute('role', 'menu');
    this.addEventListener('keydown', this.key);
  }
  override disconnectedCallback() { this.removeEventListener('keydown', this.key); super.disconnectedCallback(); }

  private key = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.dispatchEvent(new CustomEvent('uic-close', { bubbles: true, composed: true }));
      return;
    }
    const items = [...this.querySelectorAll<HTMLButtonElement>(':scope > [role="menuitem"]')].filter(item => !item.disabled);
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return; // focus is in other content (a field keeps its own arrow keys)
    const last = items.length - 1;
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? last
      : event.key === 'ArrowDown' ? (at === last ? 0 : at + 1) : event.key === 'ArrowUp' ? (at === 0 ? last : at - 1) : -1;
    if (next < 0) return;
    event.preventDefault();
    items[next].focus();
  };

  protected override render() { return html`<slot></slot>`; }
}
if (typeof customElements !== 'undefined' && !customElements.get('uic-menu')) customElements.define('uic-menu', UicMenu);
declare global { interface HTMLElementTagNameMap { 'uic-menu': UicMenu } }
