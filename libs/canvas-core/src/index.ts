// Public entry of the platform-free canvas engine (no DOM, React or Node APIs).
export * from './lib/anim';
export * from './lib/answer';
export * from './lib/board';
export * from './lib/catalog';
export * from './lib/catalog-icons';
export * from './lib/compile';
export * from './lib/compose';
export * from './lib/design';
export * from './lib/document';
export * from './lib/elements';
export * from './lib/exportAsk';
export * from './lib/icons';
export * from './lib/memory';
export * from './lib/pdf';
export * from './lib/plan';
export * from './lib/reel';
export * from './lib/review';
export * from './lib/samples';
export * from './lib/session';
export * from './lib/shapes';
export * from './lib/timeline';
// Same name, different meaning in two modules: the bare name is the canvas one, the other gets a prefix.
export type { Rect, Scene } from './lib/session';
export type { Kind } from './lib/elements';
export type { Part } from './lib/shapes';
export type { Scene as ReelScene } from './lib/reel';
export type { Kind as FindingKind } from './lib/review';
export type { Part as AnswerPart } from './lib/answer';
