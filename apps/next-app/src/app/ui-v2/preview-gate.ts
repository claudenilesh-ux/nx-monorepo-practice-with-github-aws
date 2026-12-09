import { auth } from '@clerk/nextjs/server';
import { notFound } from 'next/navigation';

/**
 * V2 preview gate, called by the layout and by every page: authenticate, then require the server-only flag.
 * Only the exact value `enabled` turns the routes on. This is availability, not authorization:
 * project access stays enforced by the services.
 */
export async function requireV2Preview(): Promise<void> {
  await auth.protect();
  if (!v2Preview()) notFound();
}

/** ARCHLOOM_UI_V2_PREVIEW, exact value `enabled`: the V2 routes are on (and `/` opens them, C1 D-9). */
export const v2Preview = () => process.env.ARCHLOOM_UI_V2_PREVIEW === 'enabled';

/**
 * V2.03C-U5: the one Magic Canvas on the project's CanvasDocument (u5-canvas-workspace.spec.md §2.1). Server-only, exact
 * value `1`: the same variable and value the Diagram Service mounts its /canvas routes with (U5.0 D2-A), so one setting
 * switches both.
 */
export const canvasDocument = () => process.env.ARCHLOOM_CANVAS_DOCUMENT === '1';

/**
 * C1 Q4: the internal authoring tools (components, connections, free drawing, move, resize, delete, layer order) on the
 * creator Studio. Server-only, exact value `enabled`; absent: the creator set (select, restyle, edit text, pan/zoom, undo).
 */
export const authoringTools = () => process.env.ARCHLOOM_AUTHORING_TOOLS === 'enabled';
