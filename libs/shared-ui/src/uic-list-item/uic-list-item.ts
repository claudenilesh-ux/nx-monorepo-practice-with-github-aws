import { LitElement, html, css } from 'lit';
import '../uic-icon-button/uic-icon-button';

export class UicListItem extends LitElement {
  static override properties = { label: { type: String }, secondary: { type: String }, selected: { type: Boolean, reflect: true }, hideActions: { type: Boolean } };
  static override styles = css`
    :host { display:flex; align-items:center; gap:var(--space-2); padding:var(--space-1) var(--space-3); border-radius:var(--radius-md); color:var(--text-primary); font-size:var(--font-size-sm); --control-height:var(--touch-target,var(--space-6)) }
    :host([selected]) { background:color-mix(in srgb, var(--accent-primary) 15%, var(--bg-surface)); outline:var(--border-width) solid color-mix(in srgb, var(--accent-primary) 35%, transparent) }
    :host([selected])::before { content:''; width:var(--space-2); height:var(--space-2); flex:none; border-radius:var(--radius-full); background:var(--accent-primary) }
    .label { flex:1; min-width:0; min-height:var(--touch-target,auto); text-align:left; border:0; background:transparent; color:inherit; cursor:pointer; font:inherit; overflow-wrap:anywhere }
    .label:focus-visible { outline:var(--focus-width) solid var(--focus-ring) }
    .secondary { display:block; color:var(--text-muted); font-size:var(--font-size-sm); overflow-wrap:anywhere }
  `;
  declare label: string;
  declare secondary: string;
  declare selected: boolean;
  declare hideActions: boolean;
  private emit(name: string) { this.dispatchEvent(new CustomEvent(name, { detail: { id: this.label }, bubbles: true, composed: true })); }
  protected override render() {
    return html`<button type="button" class="label" @click=${() => this.emit('uic-select')}>${this.label}${this.secondary ? html`<span class="secondary">${this.secondary}</span>` : ''}</button>${this.hideActions ? '' : html`<uic-icon-button icon="pencil" label=${`Edit ${this.label}`} @click=${() => this.emit('uic-edit')}></uic-icon-button><uic-icon-button icon="trash-2" label=${`Delete ${this.label}`} @click=${() => this.emit('uic-delete')}></uic-icon-button>`}`;
  }
}
if (typeof customElements !== 'undefined' && !customElements.get('uic-list-item')) customElements.define('uic-list-item', UicListItem);
