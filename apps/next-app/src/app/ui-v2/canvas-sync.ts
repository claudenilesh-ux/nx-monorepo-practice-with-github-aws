// Moved to @nx-learning/canvas-sync (V2.03B unit 08a, M1). The browser wiring stays here: drafts and memory default to
// this browser's localStorage (null when it is blocked), evaluated on each call as before.
import * as shared from '@nx-learning/canvas-sync';

export { DRAFT_PREFIX, DRAFT_PREFIX_V3, draftKey, route, type Draft, type Offer, type Role, type Route } from '@nx-learning/canvas-sync';

type Local = shared.Local | null;
const browser = (): Local => { try { return localStorage; } catch { return null; } };

export const readDraft = (key: string, local: Local = browser()) => shared.readDraft(key, local);
export const writeDraft = (key: string, draft: shared.Draft | null, local: Local = browser()) => shared.writeDraft(key, draft, local);
export const dropLegacy = (key: string, source: Pick<shared.Draft, 'from' | 'fromBase'> | undefined, local: Local = browser()) => shared.dropLegacy(key, source, local);

export const draftFor = (canvas: shared.LoadedCanvas, userId: string, projectId: string, local: Local = browser()) => shared.draftFor(canvas, userId, projectId, local);

export class CanvasStore extends shared.CanvasStore {
  constructor(options: shared.CanvasStoreOptions) { super({ ...options, local: options.local === undefined ? browser() : options.local }); }
}
