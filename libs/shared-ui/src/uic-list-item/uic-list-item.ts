import { LitElement, html, css, nothing } from 'lit';
import '../uic-icon-button/uic-icon-button';
import '../uic-menu/uic-menu';

export class UicListItem extends LitElement {
  static override properties = { label: { type: String }, secondary: { type: String }, selected: { type: Boolean, reflect: true }, hideActions: { type: Boolean } };
  static override styles = css`
    :host { display:flex; align-items:center; gap:var(--list-gap,var(--space-2)); margin-bottom:var(--list-spacing,0); padding:var(--list-padding,var(--space-1) var(--space-3)); border-radius:var(--radius-md); color:var(--text-primary); font-size:var(--font-size-sm); --control-height:var(--touch-target,var(--space-6)) }
    :host([selected]) { background:var(--list-selected-background,color-mix(in srgb, var(--accent-primary) 15%, var(--bg-surface))); outline:var(--list-selected-outline,var(--border-width) solid color-mix(in srgb, var(--accent-primary) 35%, transparent)); box-shadow:var(--list-selected-shadow,none); font-weight:var(--list-selected-weight,inherit) }
    :host([selected])::before { content:''; display:var(--list-selected-marker,block); width:var(--space-2); height:var(--space-2); flex:none; border-radius:var(--radius-full); background:var(--accent-primary) }
    .label { flex:1; min-width:0; min-height:var(--touch-target,var(--list-label-height,auto)); text-align:left; border:0; background:transparent; color:inherit; cursor:pointer; font:inherit; overflow-wrap:anywhere; white-space:var(--list-label-space,normal); overflow:var(--list-label-overflow,visible); text-overflow:ellipsis }
    .label:focus-visible { outline:var(--focus-ring-width,var(--focus-width)) solid var(--focus-ring);outline-offset:var(--focus-ring-offset,0)}
    .secondary { display:block; color:var(--text-muted); font-size:var(--font-size-sm); overflow-wrap:anywhere; overflow:var(--list-label-overflow,visible); text-overflow:ellipsis }
    [popover] { position:fixed; inset:auto; margin:0; padding:0; border:0; background:none; overflow:visible; --menu-width:168px }
    /* quiet until the row is pointed at, reached by keyboard or open; always there on touch */
    @media (hover:hover) and (pointer:fine) { .more:not([expanded="true"]) { opacity:0 } :host(:hover) .more, :host(:focus-within) .more, :host([selected]) .more { opacity:1 } }
  `;
  declare label: string;
  declare secondary: string;
  declare selected: boolean;
  declare hideActions: boolean;
  private emit(name: string) { this.dispatchEvent(new CustomEvent(name, { detail: { id: this.label }, bubbles: true, composed: true })); }
  // The row's actions sit in a menu in the top layer (native popover: it closes on Escape or a click outside, over any scroll area).
  private get menu() { return this.renderRoot.querySelector<HTMLElement>('[popover]'); }
  private get more() { return this.renderRoot.querySelector<HTMLElement>('.more'); }
  private openMenu() {
    const menu = this.menu, at = this.more?.getBoundingClientRect();
    if (!menu || !at) return;
    menu.showPopover?.();
    const { width, height } = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(at.right - width, innerWidth - width - 8))}px`;
    menu.style.top = `${at.bottom + height + 8 > innerHeight ? at.top - height : at.bottom}px`;
    menu.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }
  private closeMenu() { this.menu?.hidePopover?.(); this.more?.shadowRoot?.querySelector('button')?.focus(); }
  private act(name: string) { this.closeMenu(); this.emit(name); }
  protected override render() {
    return html`<button type="button" class="label" title=${this.label} aria-current=${this.selected ? 'true' : nothing} @click=${() => this.emit('uic-select')}>${this.label}${this.secondary ? html`<span class="secondary">${this.secondary}</span>` : ''}</button>${this.hideActions ? '' : html`<uic-icon-button class="more" icon="more" label=${`Actions for ${this.label}`} expanded="false" @click=${() => this.openMenu()}></uic-icon-button>
      <div popover @toggle=${(event: Event) => this.more?.setAttribute('expanded', String((event as ToggleEvent).newState === 'open'))}>
        <uic-menu aria-label=${`Actions for ${this.label}`} @uic-close=${() => this.closeMenu()}>
          <button type="button" role="menuitem" @click=${() => this.act('uic-edit')}>Rename</button>
          <button type="button" role="menuitem" data-variant="danger" @click=${() => this.act('uic-delete')}>Delete</button>
        </uic-menu></div>`}`;
  }
}
if (typeof customElements !== 'undefined' && !customElements.get('uic-list-item')) customElements.define('uic-list-item', UicListItem);
