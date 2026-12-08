import type { Store } from '@nx-learning/canvas-core';
import { BOARD_FORMAT, BoardApiError, type BoardApi, type BoardDoc } from './board-api';

/**
 * V2.03 unit 05 (A1.4-A1.7): saving the tutor session to the project. Framework-free, so it is tested with timers.
 * - `SessionStore` is the session's store: it splits what Session.save writes into the shared board and the member's own
 *   conversation, and keeps the `.memory` key (the tutor's notes on this learner) in this browser.
 * - `DocumentSync` saves one document: 1,500 ms trailing autosave, never while the tutor draws, one save in flight with
 *   the newest queued, a save of unknown outcome resent unchanged before anything newer, backoff 10 s / 30 s / 60 s.
 */
export const AUTOSAVE_MS = 1500;
export const BACKOFF_MS = [10_000, 30_000, 60_000];

export type BoardStatus = 'idle' | 'saving' | 'saved' | 'conflict' | 'rejected' | 'error';
export interface BoardState { status: BoardStatus; unsafe: boolean; reason?: string }

type Json = Record<string, unknown>;
const sortKeys = (value: unknown): unknown => Array.isArray(value) ? value.map(sortKeys)
  : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortKeys((value as Json)[key])])) : value;
/** One spelling per document: keys sorted, as PostgreSQL JSONB returns them, so "unchanged" is a string comparison. */
export const canonical = (value: unknown) => JSON.stringify(sortKeys(value));

interface SyncOptions {
  api: Pick<BoardApi, 'save'>;
  projectId: string;
  doc: BoardDoc;
  /** The server revision `saved` came from (0: none yet). */
  revision: number;
  /** The canonical text the server holds; null when it holds nothing this page knows of. */
  saved: string | null;
  /** Viewers never save the shared board. */
  writer: boolean;
  /** True while the tutor draws a lesson: saving waits for it to finish. */
  busy: () => boolean;
  onChange: () => void;
  onCommitted?: () => void;
  onUnauthorized: () => void;
  onAccessLost: () => void;
}

export class DocumentSync {
  revision: number;
  private saved: string | null;
  private pending: string | null = null;
  /** A1.5: a save whose outcome is unknown, resent as is (same operation ID) before anything newer, so a commit replays. */
  private inDoubt: { operationId: string; expectedRevision: number; document: string } | null = null;
  private rejected: string | null = null;
  private flying = false;
  private failures = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private stopped = false;
  state: BoardState = { status: 'idle', unsafe: false };

  constructor(private readonly options: SyncOptions) {
    this.revision = options.revision;
    this.saved = options.saved;
  }

  put(text: string): void {
    if (!this.options.writer || this.stopped) return;
    if (text === this.saved && !this.inDoubt && !this.flying && this.state.status !== 'conflict') {
      // Back to what the server has: nothing to send.
      clearTimeout(this.timer);
      this.pending = null;
      if (this.state.unsafe) this.set({ status: 'saved', unsafe: false });
      return;
    }
    if (text === this.pending) return;
    this.pending = text;
    if (this.state.status === 'conflict' || this.state.status === 'error' || text === this.rejected) { this.set({ ...this.state, unsafe: true }); return; }
    this.set({ status: this.flying ? 'saving' : 'idle', unsafe: true });
    this.arm(AUTOSAVE_MS);
  }

  /** A1.5 "Keep mine": an ordinary save against the revision the server reported; it conflicts again if that moved on. */
  keepMine(): void {
    if (this.state.status !== 'conflict') return;
    this.pending ??= this.saved;
    this.set({ status: 'idle', unsafe: true });
    void this.flush();
  }

  dispose(): void { this.stopped = true; clearTimeout(this.timer); }

  private set(state: BoardState) { this.state = state; this.options.onChange(); }

  private arm(ms: number) { clearTimeout(this.timer); this.timer = setTimeout(() => void this.flush(), ms); }

  private async flush(): Promise<void> {
    if (this.stopped || this.flying) return;
    if (this.options.busy()) { this.arm(AUTOSAVE_MS); return; }
    const request = this.inDoubt ?? (this.pending === null ? null : { operationId: crypto.randomUUID(), expectedRevision: this.revision, document: this.pending });
    if (!request) return;
    if (request.document === this.pending) this.pending = null;
    this.inDoubt = request;
    this.flying = true;
    this.set({ status: 'saving', unsafe: true });
    try {
      const receipt = await this.options.api.save(this.options.projectId, this.options.doc, request);
      this.inDoubt = null;
      this.failures = 0;
      this.revision = receipt.revision;
      this.saved = request.document;
    } catch (error) {
      const code = error instanceof BoardApiError ? error.code : 'UNAVAILABLE';
      if (code !== 'UNAVAILABLE') this.inDoubt = null; // a definitive answer: nothing was committed
      this.pending ??= request.document;
      this.flying = false;
      if (this.stopped) return;
      if (code === 'REVISION_CONFLICT') {
        this.revision = (error as BoardApiError).currentRevision ?? this.revision;
        this.set({ status: 'conflict', unsafe: true });
      } else if (code === 'PAYLOAD_TOO_LARGE' || code === 'VALIDATION_ERROR' || code === 'IDEMPOTENCY_KEY_REUSED') {
        // Never resend the same refused document; a later change is tried again.
        this.rejected = request.document;
        this.set({ status: 'rejected', unsafe: true, reason: code === 'PAYLOAD_TOO_LARGE' ? 'TOO_LARGE' : (error as BoardApiError).reason });
        if (this.pending !== request.document) this.arm(AUTOSAVE_MS);
      } else if (code === 'UNAUTHORIZED') { this.stop(); this.options.onUnauthorized(); }
      else if (code === 'FORBIDDEN' || code === 'PROJECT_NOT_FOUND') { this.stop(); this.options.onAccessLost(); }
      else {
        // A1.7: "Not saved"; the same request again after 10 s, 30 s, then every 60 s.
        this.set({ status: 'error', unsafe: true });
        this.arm(BACKOFF_MS[Math.min(this.failures++, BACKOFF_MS.length - 1)]);
      }
      return;
    }
    this.flying = false;
    if (this.stopped) return;
    this.options.onCommitted?.();
    if (this.pending !== null && this.pending !== this.saved) { this.set({ status: 'saving', unsafe: true }); this.arm(AUTOSAVE_MS); }
    else { this.pending = null; this.set({ status: 'saved', unsafe: false }); }
  }

  /** A1.7: access or session lost. Nothing more is sent, and nothing is retried for the old role. */
  private stop() { this.stopped = true; clearTimeout(this.timer); this.set({ status: 'error', unsafe: true }); }
}

const RANK: BoardStatus[] = ['idle', 'saved', 'saving', 'error', 'rejected', 'conflict'];
/** The page shows one state for both documents: the most serious one, unsafe while either is. */
export function combine(a: BoardState, b: BoardState): BoardState {
  const worst = RANK.indexOf(a.status) >= RANK.indexOf(b.status) ? a : b;
  return { ...worst, unsafe: a.unsafe || b.unsafe };
}

export interface Loaded { revision: number; document: Json | null }
interface StoreOptions {
  api: Pick<BoardApi, 'save'>;
  projectId: string;
  storeKey: string;
  board: Loaded;
  chat: Loaded;
  writer: boolean;
  busy: () => boolean;
  onChange: (state: BoardState) => void;
  onUnauthorized: () => void;
  onAccessLost: () => void;
  /** A1.6: a unit 04 browser board to save to the project (its text); both documents start from it. */
  upload?: string;
  /** A1.6: called once both documents of the upload are confirmed by the server. */
  onUploaded?: () => void;
  /** Local store for the personal memory key. */
  local?: Pick<Storage, 'getItem' | 'setItem'>;
}

/** A1.4: what Session.save writes, as the two documents. */
export function splitSession(text: string): { board: string; chat: string } | null {
  let saved: Json;
  try { saved = JSON.parse(text); } catch { return null; }
  if (!saved || typeof saved !== 'object') return null;
  const { messages = [], diagrams = [], edits = { over: {}, added: [], removed: [], order: [] } } = saved;
  return { board: canonical({ format: BOARD_FORMAT, diagrams, edits }), chat: canonical({ format: BOARD_FORMAT, messages }) };
}

export class SessionStore implements Store {
  readonly board: DocumentSync;
  readonly chat: DocumentSync;
  private readonly initial: string | null;
  private committed = new Set<BoardDoc>();

  constructor(private readonly options: StoreOptions) {
    const { board, chat, upload } = options;
    const doc = (name: BoardDoc, loaded: Loaded, writer: boolean) => new DocumentSync({
      api: options.api, projectId: options.projectId, doc: name, revision: loaded.revision, writer, busy: options.busy,
      // An upload starts from nothing on the server, so its first save is sent even when it matches.
      saved: upload === undefined && loaded.document ? canonical(loaded.document) : null,
      onChange: () => options.onChange(this.state),
      onCommitted: () => { this.committed.add(name); if (this.committed.size === 2) options.onUploaded?.(); },
      onUnauthorized: options.onUnauthorized, onAccessLost: options.onAccessLost,
    });
    this.board = doc('board', board, options.writer);
    // Everyone who can open the project keeps their own conversation.
    this.chat = doc('chat', chat, true);
    this.initial = upload ?? (board.document || chat.document ? JSON.stringify({
      messages: chat.document?.messages ?? [], diagrams: board.document?.diagrams ?? [], edits: board.document?.edits,
    }) : null);
    if (upload !== undefined) this.setItem(options.storeKey, upload);
  }

  get state(): BoardState { return combine(this.board.state, this.chat.state); }

  getItem(key: string): string | null {
    if (key === this.options.storeKey) return this.initial;
    try { return (this.options.local ?? localStorage).getItem(key); } catch { return null; }
  }

  setItem(key: string, value: string): void {
    if (key !== this.options.storeKey) {
      try { (this.options.local ?? localStorage).setItem(key, value); } catch { /* storage blocked: memory is not kept */ }
      return;
    }
    const parts = splitSession(value);
    if (!parts) return;
    this.board.put(parts.board);
    this.chat.put(parts.chat);
  }

  keepMine(): void { this.board.keepMine(); this.chat.keepMine(); }

  dispose(): void { this.board.dispose(); this.chat.dispose(); }
}
