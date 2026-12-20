import { LitElement, html, css, nothing } from 'lit';
import '../uic-icon/uic-icon';

interface Choice { value: string; label: string; meta: string; disabled: boolean }

/**
 * UI-25 select: a trigger and a listbox popover (a bottom sheet below 768 px) built from the caller's own `<option>`
 * children (`value`, text, optional `data-meta` shown on the right, `disabled`). Select-only combobox pattern: focus stays
 * on the trigger, `aria-activedescendant` names the active option. Emits `uic-change` `{ value }`; the caller owns the value.
 * `label` is the accessible name; `heading` is an optional caption at the top of the list.
 */
export class UicSelect extends LitElement {
  static override properties = {
    value: { type: String }, label: { type: String }, heading: { type: String }, disabled: { type: Boolean, reflect: true },
    open: { state: true }, active: { state: true },
  };
  static override styles = css`
    :host{display:inline-block;position:relative;min-width:0;max-width:100%;vertical-align:middle}
    .trigger{display:inline-flex;align-items:center;gap:var(--space-2);box-sizing:border-box;width:var(--select-width,auto);max-width:100%;min-height:var(--select-height,36px);padding:0 var(--space-2) 0 var(--space-3);border:var(--border-width,1px) solid var(--select-border,var(--control-border,var(--border-default)));border-radius:var(--select-radius,var(--radius-md));background:var(--select-background,var(--bg-surface));color:var(--text-primary);font:inherit;font-size:var(--select-font-size,14px);font-weight:var(--select-font-weight,600);cursor:pointer}
    .trigger:hover:not(:disabled){background:var(--bg-hover)}
    .trigger:focus-visible{outline:var(--focus-ring-width,2px) solid var(--focus-ring);outline-offset:var(--focus-ring-offset,2px)}
    .trigger:disabled{opacity:.5;cursor:default}
    .text{flex:1;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;text-align:left}
    .chev{flex:none;color:var(--text-muted);transition:transform var(--dur-quick,.15s) var(--ease-standard,ease)}
    :host([data-open]) .chev{transform:rotate(180deg)}
    .list{box-sizing:border-box;margin:0;inset:auto;min-width:260px;max-width:min(420px,calc(100vw - 16px));max-height:min(60vh,420px);overflow:auto;padding:6px;border:var(--border-width,1px) solid var(--border-default);border-radius:var(--radius-lg);background:var(--bg-surface);color:var(--text-primary);box-shadow:var(--glass-shadow,0 12px 32px color-mix(in srgb,var(--text-primary) 18%,transparent))}
    .list:not(:popover-open){display:none}
    .heading{padding:8px 10px 6px;color:var(--text-muted);font-size:11px;letter-spacing:.08em;text-transform:uppercase}
    [role=option]{display:grid;grid-template-columns:20px minmax(0,1fr) auto;align-items:center;gap:var(--space-2);min-height:40px;padding:0 var(--space-3) 0 var(--space-2);border-radius:var(--radius-md);font-size:14px;cursor:pointer}
    [role=option] .label{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
    [role=option] .meta{color:var(--text-muted);font-size:13px;white-space:nowrap}
    [role=option][aria-selected=true]{font-weight:700}
    [role=option][aria-selected=true] .meta{font-weight:600}
    [role=option].active{background:var(--bg-hover);outline:var(--focus-ring-width,2px) solid var(--focus-ring);outline-offset:-2px}
    [role=option][aria-disabled=true]{color:var(--text-faint,var(--text-muted));cursor:default}
    @media (max-width:767px){
      .trigger{min-height:var(--touch-target,44px)}
      .list{position:fixed;inset:auto 8px 8px 8px !important;width:auto;max-width:none;min-width:0;max-height:70vh;padding:8px 8px 12px;border-radius:22px}
      .list::before{content:"";display:block;width:36px;height:4px;margin:4px auto 10px;border-radius:2px;background:var(--border-default)}
      .list::backdrop{background:var(--bg-overlay)}
      [role=option]{min-height:var(--touch-target,44px)}
    }
    @media (prefers-reduced-motion:reduce){.chev{transition:none}}
  `;
  declare value: string;
  declare label: string;
  declare heading: string;
  declare disabled: boolean;
  declare open: boolean;
  declare active: number;
  private watcher?: MutationObserver;

  constructor() { super(); this.open = false; this.active = -1; this.value = ''; }

  override connectedCallback() {
    super.connectedCallback();
    if (typeof MutationObserver !== 'undefined') {
      this.watcher = new MutationObserver(() => this.requestUpdate());
      this.watcher.observe(this, { childList: true, subtree: true, characterData: true, attributes: true });
    }
  }
  override disconnectedCallback() { this.watcher?.disconnect(); this.close(false); super.disconnectedCallback(); }

  private get choices(): Choice[] {
    return [...this.querySelectorAll('option')].map(option => ({ value: option.value, label: option.textContent?.trim() ?? '', meta: option.dataset['meta'] ?? '', disabled: option.disabled }));
  }
  private get list() { return this.renderRoot.querySelector<HTMLElement>('.list'); }
  private get trigger() { return this.renderRoot.querySelector<HTMLButtonElement>('.trigger'); }

  private outside = (event: Event) => { if (!event.composedPath().includes(this)) this.close(false); };
  private resize = () => this.close(false);

  private show() {
    const choices = this.choices;
    if (this.disabled || this.open || !choices.length) return;
    const selected = choices.findIndex(choice => choice.value === this.value);
    this.active = selected >= 0 ? selected : choices.findIndex(choice => !choice.disabled);
    this.open = true;
    this.toggleAttribute('data-open', true);
    document.addEventListener('pointerdown', this.outside, true);
    window.addEventListener('resize', this.resize);
    void this.updateComplete.then(() => {
      const list = this.list, trigger = this.trigger;
      if (!list || !trigger) return;
      const box = trigger.getBoundingClientRect();
      Object.assign(list.style, { position: 'fixed', top: `${box.bottom + 8}px`, left: `${Math.max(8, Math.min(box.left, window.innerWidth - 268))}px` });
      list.showPopover?.();
      list.querySelector('.active')?.scrollIntoView?.({ block: 'nearest' });
    });
  }

  private close(focus = true) {
    if (!this.open) return;
    this.open = false;
    this.toggleAttribute('data-open', false);
    document.removeEventListener('pointerdown', this.outside, true);
    window.removeEventListener('resize', this.resize);
    const list = this.list;
    if (list?.matches?.(':popover-open')) list.hidePopover();
    if (focus) this.trigger?.focus();
  }

  private choose(index: number) {
    const choice = this.choices[index];
    if (!choice || choice.disabled) return;
    this.close();
    if (choice.value === this.value) return;
    this.value = choice.value;
    this.dispatchEvent(new CustomEvent('uic-change', { detail: { value: choice.value }, bubbles: true, composed: true }));
  }

  private move(from: number, step: number) {
    const choices = this.choices;
    for (let i = 1; i <= choices.length; i += 1) {
      const at = (from + step * i + choices.length * i) % choices.length;
      if (!choices[at].disabled) { this.active = at; break; }
    }
    void this.updateComplete.then(() => this.list?.querySelector('.active')?.scrollIntoView?.({ block: 'nearest' }));
  }

  private key(event: KeyboardEvent) {
    const key = event.key;
    if (!this.open) {
      if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Enter' || key === ' ') { event.preventDefault(); this.show(); }
      return;
    }
    const last = this.choices.length - 1;
    if (key === 'Escape') { event.preventDefault(); event.stopPropagation(); this.close(); }
    else if (key === 'Tab') this.close(false);
    else if (key === 'ArrowDown') { event.preventDefault(); this.move(this.active, 1); }
    else if (key === 'ArrowUp') { event.preventDefault(); this.move(this.active, -1); }
    else if (key === 'Home') { event.preventDefault(); this.move(-1, 1); }
    else if (key === 'End') { event.preventDefault(); this.move(last + 1, -1); }
    else if (key === 'Enter' || key === ' ') { event.preventDefault(); this.choose(this.active); }
    else if (key.length === 1) {
      const choices = this.choices, char = key.toLowerCase();
      for (let i = 1; i <= choices.length; i += 1) {
        const at = (this.active + i) % choices.length;
        if (!choices[at].disabled && choices[at].label.toLowerCase().startsWith(char)) { this.active = at; break; }
      }
    }
  }

  protected override render() {
    const choices = this.choices;
    const selected = choices.find(choice => choice.value === this.value);
    return html`<button class="trigger" type="button" role="combobox" aria-haspopup="listbox" aria-controls="list" aria-expanded=${this.open ? 'true' : 'false'}
        aria-label=${this.label || nothing} aria-activedescendant=${this.open && this.active >= 0 ? `option-${this.active}` : nothing} ?disabled=${this.disabled}
        @click=${() => (this.open ? this.close() : this.show())} @keydown=${this.key}>
        <span class="text">${selected?.label ?? ''}</span><uic-icon class="chev" name="chevron-down" size="sm"></uic-icon></button>
      <div class="list" id="list" role="listbox" popover="manual" aria-label=${this.label || nothing} @pointerdown=${(event: Event) => event.preventDefault()}>
        ${this.heading ? html`<div class="heading" aria-hidden="true">${this.heading}</div>` : nothing}
        ${this.open ? choices.map((choice, index) => html`<div role="option" id=${`option-${index}`} class=${index === this.active ? 'active' : ''}
          aria-selected=${choice.value === this.value ? 'true' : 'false'} aria-disabled=${choice.disabled ? 'true' : nothing}
          @pointermove=${() => { if (!choice.disabled) this.active = index; }} @click=${() => this.choose(index)}>
          <span>${choice.value === this.value ? html`<uic-icon name="check" size="sm"></uic-icon>` : nothing}</span><span class="label">${choice.label}</span><span class="meta">${choice.meta}</span></div>`) : nothing}
      </div>`;
  }
}
if (typeof customElements !== 'undefined' && !customElements.get('uic-select')) customElements.define('uic-select', UicSelect);
declare global { interface HTMLElementTagNameMap { 'uic-select': UicSelect } }
