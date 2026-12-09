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

/** G1/G5: the unsaved canvas of one signed-in user in one project, in this browser only. */
export const DRAFT_PREFIX = 'archloom.v2.canvas-draft:';
export const draftKey = (userId: string, projectId: string) => `${DRAFT_PREFIX}${userId}:${projectId}`;
export interface Draft { base: number; text: string }
type Local = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const browser = (): Local | null => { try { return localStorage; } catch { return null; } };

export function readDraft(key: string, local: Local | null = browser()): Draft | null {
  try {
    const value = JSON.parse(local?.getItem(key) ?? 'null');
    return value && Number.isInteger(value.base) && value.base >= 0 && typeof value.text === 'string' ? { base: value.base, text: value.text } : null;
  } catch { return null; }
}
export function writeDraft(key: string, draft: Draft | null, local: Local | null = browser()): void {
  try { if (draft) local?.setItem(key, JSON.stringify(draft)); else local?.removeItem(key); } catch { /* storage blocked: the page still warns before leaving */ }
}

interface Options {
  canvasApi: { save: (projectId: string, request: DocumentSave) => Promise<{ revision: number }> };
  boards: Pick<BoardApi, 'save'>;
  projectId: string;
  storeKey: string;
  /** Where the draft of this user and project is kept (draftKey). */
  draft: string;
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

  constructor(private readonly options: Options) {
    const { canvas, chat, projectId } = options;
    this.local = options.local === undefined ? browser() : options.local;
    const common = { busy: options.busy, onChange: () => options.onChange(this.state), onUnauthorized: options.onUnauthorized, onAccessLost: options.onAccessLost, onReadOnly: options.onReadOnly };
    this.canvas = new DocumentSync({
      ...common, send: (request) => options.canvasApi.save(projectId, request), revision: canvas.revision, writer: options.writable,
      // The empty canvas of a NEW project counts as saved: opening a project never creates its document.
      saved: canvas.text,
      onDraft: (text) => { if (options.writable) writeDraft(options.draft, text === null ? null : { base: this.canvas.base, text }, this.local); },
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
