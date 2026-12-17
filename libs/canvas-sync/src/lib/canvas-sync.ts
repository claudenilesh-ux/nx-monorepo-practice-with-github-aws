import { parseCanvasDocument2, serializeCanvasDocument2, upgradeCanvasDocument, upgradeToFormat2, type Store } from '@nx-learning/canvas-core';
import { BOARD_FORMAT, type BoardApi, type DocumentSave } from './board-api';
import { DocumentSync, canonical, combine, type BoardState, type Loaded } from './board-sync';
import type { Authority, LoadedCanvas } from './canvas-api';
import type { Local } from './contract';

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
 * G1/G5: the unsaved canvas of one signed-in user in one project, on this device only (`local`: the platform's storage,
 * injected by the host: localStorage on the web, a hydrated DeviceCache on native; null: none available).
 * C2a.4 (contract §9.5): a format-1 canvas keeps its draft under v2 (as before, so an old client still finds it); a
 * format-2 canvas writes under v3, which an old client never reads or prunes (F24). `upgraded`: the v3 draft carries the
 * content of a v2 draft (upgraded in memory, base kept): the v2 draft is removed only once that content is saved or
 * discarded, and a stale one goes through conflict recovery.
 */
export const DRAFT_PREFIX = 'archloom.v2.canvas-draft:';
export const DRAFT_PREFIX_V3 = 'archloom.v3.canvas-draft:';
export const draftKey = (userId: string, projectId: string, format: 1 | 2 = 1) => `${format === 2 ? DRAFT_PREFIX_V3 : DRAFT_PREFIX}${userId}:${projectId}`;
/** upgraded: the content continues a v2 draft; from / fromBase: that v2 draft's exact text and its own base (kept apart
 * from `base`, which follows the saves), the identity under which it is removed (IR-1). */
export interface Draft { base: number; text: string; upgraded?: true; from?: string; fromBase?: number }
const revision = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0;

export function readDraft(key: string, local: Local | null): Draft | null {
  try {
    const value = JSON.parse(local?.getItem(key) ?? 'null');
    return value && revision(value.base) && typeof value.text === 'string' ? { base: value.base, text: value.text, ...(value.upgraded === true && { upgraded: true as const }), ...(typeof value.from === 'string' && { from: value.from }), ...(revision(value.fromBase) && { fromBase: value.fromBase }) } : null;
  } catch { return null; }
}
/** §9.5 (STRICT review N2, IR-1): the v2 draft an upgraded draft continues goes only while it is still that draft, the same
 * text against the same base; any other v2 draft (written under W = 1 after the upgrade, even with the same text) is kept.
 * A source without its base (a v3 draft written before IR-1) never removes one. */
export function dropLegacy(key: string, source: Pick<Draft, 'from' | 'fromBase'> | undefined, local: Local | null): void {
  const old = readDraft(key, local);
  if (old && source && old.text === source.from && old.base === source.fromBase) writeDraft(key, null, local); // a missing from/fromBase never matches
}
export function writeDraft(key: string, draft: Draft | null, local: Local | null): void {
  try { if (draft) local?.setItem(key, JSON.stringify(draft)); else local?.removeItem(key); } catch { /* storage blocked: the page still warns before leaving */ }
}

/** A draft to offer: where it is stored, and (upgraded) the v2 draft it continues. */
export type Offer = Draft & { key: string; legacy?: string };
/** A draft worth offering: valid canvas text that differs from what the server holds. Anything else is dropped. */
function usable(draft: Draft | null, canvas: LoadedCanvas, key: string, local: Local | null): Draft | null {
  if (!draft) return null;
  let ok = false;
  try { ok = draft.text !== canvas.text && upgradeCanvasDocument(JSON.parse(draft.text)).ok; } catch { ok = false; }
  if (!ok) writeDraft(key, null, local);
  return ok ? draft : null;
}
/**
 * C2a.4 (contract §9.5): the draft of this user and project for a canvas of the server's format. Format 1: the v2 draft,
 * exactly as before; a format-2 (v3) draft is kept, never offered or deleted here (kept). Format 2: the v3 draft, else the
 * v2 draft upgraded in memory with its base kept (upgraded); a v2 draft that cannot be upgraded is kept and reported.
 * Only a draft equal to the server's canvas, or one invalid in its own format, is removed.
 */
export function draftFor(canvas: LoadedCanvas, userId: string, projectId: string, local: Local | null): { offer: Offer | null; kept: boolean } {
  const v2 = draftKey(userId, projectId, 1), v3 = draftKey(userId, projectId, 2);
  if (canvas.schemaVersion === 1) {
    const draft = usable(readDraft(v2, local), canvas, v2, local);
    return { offer: draft && { ...draft, key: v2 }, kept: !!readDraft(v3, local) };
  }
  const own = readDraft(v3, local);
  if (own) {
    let ok = false;
    try { ok = parseCanvasDocument2(JSON.parse(own.text)).ok; } catch { ok = false; }
    if (ok && own.text !== canvas.text) return { offer: { ...own, key: v3, ...(own.upgraded && { legacy: v2 }) }, kept: false };
    writeDraft(v3, null, local);
    if (ok && own.upgraded) dropLegacy(v2, own, local); // its content is what the server holds (any other v2 draft stays)
    return { offer: null, kept: false };
  }
  const old = readDraft(v2, local);
  if (!old) return { offer: null, kept: false };
  let text: string | null = null;
  try { const up = upgradeToFormat2(JSON.parse(old.text)); if (up.ok) text = serializeCanvasDocument2(up.document); } catch { text = null; }
  if (text === null) return { offer: null, kept: true }; // never deleted: an old client (W = 1) can still open it
  if (text === canvas.text) { writeDraft(v2, null, local); return { offer: null, kept: false }; }
  return { offer: { base: old.base, text, upgraded: true, from: old.text, fromBase: old.base, key: v2, legacy: v2 }, kept: false };
}

export interface CanvasStoreOptions {
  canvasApi: { save: (projectId: string, request: DocumentSave) => Promise<{ revision: number }> };
  boards: Pick<BoardApi, 'save'>;
  projectId: string;
  storeKey: string;
  /** Where the draft of this user and project is kept (draftKey, in the canvas's format). */
  draft: string;
  /** C2a.4: the v2 draft (key, and its text and base when upgraded) whose content this canvas continues: removed, if
   * unchanged, once that content is saved (§9.5, IR-1). */
  upgradedFrom?: { key: string } & Pick<Draft, 'from' | 'fromBase'>;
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
  /** Draft and memory storage of this device; none when absent (the web host passes localStorage). */
  local?: Local | null;
}

export class CanvasStore implements Store {
  readonly canvas: DocumentSync;
  readonly chat: DocumentSync;
  private readonly local: Local | null;
  private upgradedFrom?: CanvasStoreOptions['upgradedFrom'];

  constructor(private readonly options: CanvasStoreOptions) {
    const { canvas, chat, projectId } = options;
    this.local = options.local ?? null;
    this.upgradedFrom = options.upgradedFrom;
    const common = { busy: options.busy, onChange: () => options.onChange(this.state), onUnauthorized: options.onUnauthorized, onAccessLost: options.onAccessLost, onReadOnly: options.onReadOnly };
    this.canvas = new DocumentSync({
      ...common, send: (request) => options.canvasApi.save(projectId, request), revision: canvas.revision, writer: options.writable,
      // The empty canvas of a NEW project counts as saved: opening a project never creates its document.
      saved: canvas.text,
      onDraft: (text) => {
        if (!options.writable) return;
        const from = this.upgradedFrom;
        writeDraft(options.draft, text === null ? null : { base: this.canvas.base, text, ...(from && { upgraded: true as const, from: from.from, ...(from.fromBase !== undefined && { fromBase: from.fromBase }) }) }, this.local);
        // saved (or restored): the upgraded content is the server's now; later drafts are ordinary format-2 drafts (N1)
        if (text === null && from) { dropLegacy(from.key, from, this.local); this.upgradedFrom = undefined; }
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

  /** G5: role downgrade or access loss: nothing more is sent for the old role; the draft stays on this device. */
  stopWrites(): void { this.canvas.dispose(); }

  dispose(): void { this.canvas.dispose(); this.chat.dispose(); }
}
