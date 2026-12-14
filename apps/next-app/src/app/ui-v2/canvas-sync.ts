import type { Store } from '@nx-learning/canvas-core';
import { BOARD_FORMAT, type BoardApi, type DocumentSave } from './board-api';
import { DocumentSync, canonical, combine, type BoardState, type Loaded } from './board-sync';
import type { Authority, LoadedCanvas } from './canvas-api';

/**
 * V2.03C-U5: persistence of the one canvas workspace.
 * - `route`: which workspace a project opens in (U5 §2.1, G2), from the server flag, the canvas load and the member's role.
 * - `CanvasStore`: the Store a CanvasSession writes through. `<key>.canvas` is the project's canonical document (one
 *   DocumentSync, PUT /canvas); `<key>.chat` the member's own conversation (PUT /board/chat, never in /canvas, A12);
 *   `<key>.memory` stays in this browser. Unsaved canvas text is kept as a local draft per user and project (G1) until the
 *   server confirms it or the member discards it.
 */
export type Role = 'OWNER' | 'EDITOR' | 'VIEWER';
export type Route =
  | { kind: 'legacy'; readOnly: boolean }           // today's workspace (flag off, LEGACY, or FROZEN/MAINTENANCE with no document)
  | { kind: 'canvas'; writable: boolean; state: Authority['state'] };

/**
 * G2: only a successful, valid load reaches here (a failed, unauthorized or invalid one is an error screen, never this).
 * NEW and CANVAS are writable when both the role and the database allow it; FROZEN and MAINTENANCE are read only, also
 * as the legacy fallback when they have no canonical document yet; LEGACY keeps today's workspace and its writer rules.
 */
export function route(enabled: boolean, loaded: Pick<LoadedCanvas, 'revision' | 'authority'> | null, role: Role): Route {
  if (!enabled || !loaded) return { kind: 'legacy', readOnly: false };
  const { state, writable } = loaded.authority;
  if (state === 'LEGACY') return { kind: 'legacy', readOnly: false };
  if ((state === 'FROZEN' || state === 'MAINTENANCE') && loaded.revision === 0) return { kind: 'legacy', readOnly: true };
  return { kind: 'canvas', writable: writable && role !== 'VIEWER' && (state === 'NEW' || state === 'CANVAS'), state };
}

/**
 * G1/G5: the unsaved canvas of one signed-in user in one project, in this browser only.
 * C2a.4 (contract §9.5): a format-1 canvas keeps its draft under v2 (as before, so an old client still finds it); a
 * format-2 canvas writes under v3, which an old client never reads or prunes (F24). `upgraded`: the v3 draft carries the
 * content of a v2 draft (upgraded in memory, base kept): the v2 draft is removed only once that content is saved or
 * discarded, and a stale one goes through conflict recovery.
 */
export const DRAFT_PREFIX = 'archloom.v2.canvas-draft:';
export const DRAFT_PREFIX_V3 = 'archloom.v3.canvas-draft:';
export const draftKey = (userId: string, projectId: string, format: 1 | 2 = 1) => `${format === 2 ? DRAFT_PREFIX_V3 : DRAFT_PREFIX}${userId}:${projectId}`;
/** upgraded: the content continues a v2 draft; from: that v2 draft's exact text, which is removed only while unchanged. */
export interface Draft { base: number; text: string; upgraded?: true; from?: string }
type Local = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const browser = (): Local | null => { try { return localStorage; } catch { return null; } };

export function readDraft(key: string, local: Local | null = browser()): Draft | null {
  try {
    const value = JSON.parse(local?.getItem(key) ?? 'null');
    return value && Number.isInteger(value.base) && value.base >= 0 && typeof value.text === 'string' ? { base: value.base, text: value.text, ...(value.upgraded === true && { upgraded: true as const }), ...(typeof value.from === 'string' && { from: value.from }) } : null;
  } catch { return null; }
}
/** §9.5 (STRICT review N2): the v2 draft an upgraded draft continues goes only while it still holds that content; a newer
 * v2 draft (written under W = 1 after the upgrade) is kept. */
export function dropLegacy(key: string, from: string | undefined, local: Local | null = browser()): void {
  if (from !== undefined && readDraft(key, local)?.text === from) writeDraft(key, null, local);
}
export function writeDraft(key: string, draft: Draft | null, local: Local | null = browser()): void {
  try { if (draft) local?.setItem(key, JSON.stringify(draft)); else local?.removeItem(key); } catch { /* storage blocked: the page still warns before leaving */ }
}

interface Options {
  canvasApi: { save: (projectId: string, request: DocumentSave) => Promise<{ revision: number }> };
  boards: Pick<BoardApi, 'save'>;
  projectId: string;
  storeKey: string;
  /** Where the draft of this user and project is kept (draftKey, in the canvas's format). */
  draft: string;
  /** C2a.4: the v2 draft (key, and its text when upgraded) whose content this canvas continues: removed, if unchanged,
   * once that content is saved (§9.5). */
  upgradedFrom?: { key: string; text: string };
  canvas: LoadedCanvas;
  chat: Loaded;
  /** Role and authority both allow writing the canvas (route(...).writable). */
  writable: boolean;
  busy: () => boolean;
  onChange: (state: BoardState) => void;
  onUnauthorized: () => void;
  onAccessLost: () => void;
  onReadOnly: (state?: string) => void;
  /** G1: the member chose to continue from their draft: it is the starting canvas and is saved against `canvas.revision`. */
  resume?: string;
  local?: Local | null;
}

export class CanvasStore implements Store {
  readonly canvas: DocumentSync;
  readonly chat: DocumentSync;
  private readonly local: Local | null;
  private upgradedFrom?: { key: string; text: string };

  constructor(private readonly options: Options) {
    const { canvas, chat, projectId } = options;
    this.local = options.local === undefined ? browser() : options.local;
    this.upgradedFrom = options.upgradedFrom;
    const common = { busy: options.busy, onChange: () => options.onChange(this.state), onUnauthorized: options.onUnauthorized, onAccessLost: options.onAccessLost, onReadOnly: options.onReadOnly };
    this.canvas = new DocumentSync({
      ...common, send: (request) => options.canvasApi.save(projectId, request), revision: canvas.revision, writer: options.writable,
      // The empty canvas of a NEW project counts as saved: opening a project never creates its document.
      saved: canvas.text,
      onDraft: (text) => {
        if (!options.writable) return;
        const from = this.upgradedFrom;
        writeDraft(options.draft, text === null ? null : { base: this.canvas.base, text, ...(from && { upgraded: true as const, from: from.text }) }, this.local);
        // saved (or restored): the upgraded content is the server's now; later drafts are ordinary format-2 drafts (N1)
        if (text === null && from) { dropLegacy(from.key, from.text, this.local); this.upgradedFrom = undefined; }
      },
    });
    this.chat = new DocumentSync({
      ...common, send: (request) => options.boards.save(projectId, 'chat', request), revision: chat.revision, writer: true,
      saved: chat.document ? canonical(chat.document) : null,
    });
    if (options.resume !== undefined) this.canvas.put(options.resume);
  }

  get state(): BoardState { return combine(this.canvas.state, this.chat.state); }

  getItem(key: string): string | null {
    const { storeKey, canvas, chat, resume } = this.options;
    if (key === `${storeKey}.canvas`) return resume ?? canvas.text;
    if (key === `${storeKey}.chat`) return chat.document ? JSON.stringify({ messages: chat.document.messages ?? [] }) : null;
    try { return this.local?.getItem(key) ?? null; } catch { return null; }
  }

  setItem(key: string, value: string): void {
    const { storeKey } = this.options;
    if (key === `${storeKey}.canvas`) { this.canvas.put(value); return; }
    if (key === `${storeKey}.chat`) {
      let messages: unknown;
      try { messages = JSON.parse(value)?.messages; } catch { return; }
      if (Array.isArray(messages)) this.chat.put(canonical({ format: BOARD_FORMAT, messages }));
      return;
    }
    try { this.local?.setItem(key, value); } catch { /* storage blocked: memory is not kept */ }
  }

  /** G5: role downgrade or access loss: nothing more is sent for the old role; the draft stays in this browser. */
  stopWrites(): void { this.canvas.dispose(); }

  dispose(): void { this.canvas.dispose(); this.chat.dispose(); }
}
