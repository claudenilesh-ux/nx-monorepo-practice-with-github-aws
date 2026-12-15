// Moved to @nx-learning/canvas-sync (V2.03B unit 08a, M1). The browser wiring stays here: the legacy session store keeps
// the tutor's `.memory` key in this browser's localStorage, read lazily as before (a blocked storage reads as nothing).
import { SessionStore as SharedSessionStore, type SessionStoreOptions } from '@nx-learning/canvas-sync';

export {
  AUTOSAVE_MS, BACKOFF_MS, DocumentSync, canonical, combine, splitSession,
  type BoardState, type BoardStatus, type Loaded, type Send, type SyncOptions,
} from '@nx-learning/canvas-sync';

const browser: NonNullable<SessionStoreOptions['local']> = { getItem: (key) => localStorage.getItem(key), setItem: (key, value) => localStorage.setItem(key, value) };

export class SessionStore extends SharedSessionStore {
  constructor(options: SessionStoreOptions) { super({ ...options, local: options.local ?? browser }); }
}
