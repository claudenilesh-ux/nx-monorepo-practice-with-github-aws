import { LitElement, css, html } from 'lit';
import '@nx-learning/shared-ui';
import type { Project } from '@nx-learning/project-data';

export type SidebarTab = 'mine' | 'shared';

const SEARCH_FROM = 8;

export class SicSidebar extends LitElement {
  static override properties = {
    isOpen: { type: Boolean },
    activeTab: { type: String },
    projects: { attribute: false },
    selectedId: { attribute: false },
    loading: { type: Boolean },
    loadError: { type: Boolean },
    sharedProjects: { attribute: false },
    sharedLoading: { type: Boolean },
    sharedLoadError: { type: Boolean },
  };

  static override styles = css`
    :host {
      position: absolute;
      inset: var(--space-3) auto var(--space-3) var(--space-3);
      width: min(var(--sidebar-width), calc(100% - 2 * var(--space-3)));
      pointer-events: none;
      z-index: 1;
    }
    aside {
      box-sizing: border-box;
      display: flex;
      flex-direction: column;
      height: 100%;
      width: 100%;
      background: var(--bg-surface);
      border: var(--border-width) solid var(--border-default);
      border-radius: var(--radius-lg);
      transform: translateX(calc(-100% - var(--space-3)));
      transition: transform var(--motion-sidebar) ease;
      pointer-events: none;
      overflow: hidden;
    }
    aside.open { transform: translateX(0); pointer-events: auto; }
    header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: var(--space-3) var(--space-4);
      border-bottom: var(--border-width) solid var(--border-default);
    }
    h2 { font-size: var(--font-size-sm); margin: 0; }
    uic-tabs {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-height: 0;
      overflow: hidden;
      padding: 0 var(--space-3);
    }
    uic-scroll-area { height: 100%; min-height: 0; }
    uic-empty-state { padding: var(--space-4); }
    .search { box-sizing: border-box; width: 100%; min-height: 40px; margin: var(--space-2) 0; padding: 0 var(--space-3); border: var(--border-width) solid var(--control-border, var(--border-default)); border-radius: var(--radius-md); background: var(--bg-surface); color: var(--text-primary); font: inherit; }
    .search:focus-visible { outline: var(--focus-width, 2px) solid var(--focus-ring); outline-offset: -1px; }
    footer { flex: 0 0 auto; padding: var(--space-3); border-top: var(--border-width) solid var(--border-default); }
    @media (prefers-reduced-motion: reduce) {
      aside { transition: none; }
    }
  `;

  declare isOpen: boolean;
  declare activeTab: SidebarTab;
  declare projects: Project[];
  declare selectedId: string | null;
  declare loading: boolean;
  declare loadError: boolean;
  declare sharedProjects: (Project & { accessRole: 'EDITOR' | 'VIEWER' })[];
  declare sharedLoading: boolean;
  declare sharedLoadError: boolean;

  private readonly items = [
    { id: 'mine', label: 'My Projects' },
    { id: 'shared', label: 'Shared with me' },
  ];

  constructor() {
    super();
    this.isOpen = false;
    this.activeTab = 'mine';
    this.projects = [];
    this.selectedId = null;
    this.loading = false;
    this.loadError = false;
    this.sharedProjects = [];
    this.sharedLoading = false;
    this.sharedLoadError = false;
  }

  private query = '';
  /** The rows whose name holds the search words; the field shows only for a list too long to scan. */
  private matching<T extends Project>(list: T[]) {
    const words = this.query.trim().toLowerCase();
    return words && list.length > SEARCH_FROM ? list.filter(project => project.name.toLowerCase().includes(words)) : list;
  }
  private search(list: Project[]) {
    return list.length > SEARCH_FROM ? html`<input class="search" type="search" aria-label="Search projects" placeholder="Search projects" .value=${this.query}
      @input=${(event: Event) => { this.query = (event.target as HTMLInputElement).value; this.requestUpdate(); }}>
      ${this.matching(list).length ? '' : html`<p role="status">No project matches your search.</p>`}` : '';
  }

  private emit(name: string) {
    this.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true }));
  }

  private projectAction(event: Event, action: string, id: string) {
    event.stopPropagation();
    this.dispatchEvent(new CustomEvent(action, { detail: { id }, bubbles: true, composed: true }));
  }

  private tabChange(event: CustomEvent<{ value: SidebarTab }>) {
    event.stopPropagation();
    this.dispatchEvent(new CustomEvent('tab-change', {
      detail: event.detail,
      bubbles: true,
      composed: true,
    }));
  }

  private handleKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      this.emit('sidebar-close');
    }
  }

  protected override render() {
    return html`
      <aside
        class=${this.isOpen ? 'open' : ''}
        ?inert=${!this.isOpen}
        aria-hidden=${!this.isOpen}
        @keydown=${this.handleKeydown}
      >
        <slot name="brand"></slot>
        <header part="header">
          <h2 part="heading">Projects</h2>
          <uic-icon-button
            part="close"
            icon="x"
            label="Close projects sidebar"
            @click=${() => this.emit('sidebar-close')}
          ></uic-icon-button>
        </header>

        <uic-tabs
          part="body"
          .items=${this.items}
          .value=${this.activeTab}
          panels
          @uic-change=${this.tabChange}
        >
          <uic-scroll-area slot="panel-mine">
            ${this.loading ? html`<p role="status">Loading projects…</p>` : this.loadError ? html`<p>Projects could not be loaded.</p>` : this.projects.length ? html`${this.search(this.projects)}${this.matching(this.projects).map(project => html`
              <uic-list-item label=${project.name} ?selected=${project.id === this.selectedId}
                @uic-select=${(event: Event) => this.projectAction(event, 'project-select', project.id)}
                @uic-edit=${(event: Event) => this.projectAction(event, 'project-edit', project.id)}
                @uic-delete=${(event: Event) => this.projectAction(event, 'project-delete', project.id)}></uic-list-item>
            `)}` : html`<uic-empty-state heading="No projects yet"></uic-empty-state>`}
          </uic-scroll-area>
          <uic-scroll-area slot="panel-shared">
            ${this.sharedLoading ? html`<p role="status">Loading shared projects…</p>` : this.sharedLoadError ? html`<p role="alert">Shared projects could not be loaded.</p><uic-button @click=${() => this.emit('shared-retry')}>Retry</uic-button>` : this.sharedProjects.length ? html`${this.search(this.sharedProjects)}${this.matching(this.sharedProjects).map(project => html`
              <uic-list-item label=${project.name} secondary=${project.accessRole === 'EDITOR' ? 'Editor' : 'Viewer'} ?selected=${project.id === this.selectedId} .hideActions=${true}
                @uic-select=${(event: Event) => this.projectAction(event, 'project-select', project.id)}></uic-list-item>
            `)}` : html`<p>No projects have been shared with you yet.</p>`}
          </uic-scroll-area>
        </uic-tabs>

        <footer part="footer">
          <uic-button full-width ?disabled=${this.loading || this.loadError} @click=${() => this.emit('project-create')}>
            <uic-icon name="plus" size="sm"></uic-icon>
            New Project
          </uic-button>
        </footer>
      </aside>
    `;
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('sic-sidebar')) {
  customElements.define('sic-sidebar', SicSidebar);
}
