// Browser renderer of the canvas engine: whiteboard, chat panel, frame painter and MP4/PNG/PDF export.
export { default as Tutor, useTutor, TutorStyles, TutorFrame, SYSTEM_FONTS, type TutorOptions } from './lib/Tutor';
export { default as Whiteboard, NODE_MIME, type BoardApi, type Design } from './lib/Whiteboard';
export { default as Chat, type Incoming } from './lib/Chat';
export { default as Parts } from './lib/Parts';
export * from './lib/Waiting';
export * from './lib/Tools';
export * from './lib/frame';
export * from './lib/exporter';
export * from './lib/video';
export * from './lib/platform';
export * from './lib/Living';
