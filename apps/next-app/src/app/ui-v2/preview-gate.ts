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

/**
 * V2.03D R3.1: the Canvas V2 routes (the /ui-v2 shell and /ui-v2/editor[/<id>]) are open with the preview or the rollout.
 * Only the editor uses it: the gallery stays behind the preview flag alone.
 */
export async function requireCanvasV2(): Promise<void> {
  await auth.protect();
  if (!v2Preview() && !canvasV2Rollout()) notFound();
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

let rolloutWarned = false;
/**
 * V2.03D R3.1: ARCHLOOM_CANVAS_V2_ROLLOUT, exact value `enabled`: Canvas V2 is the sole supported canvas (V2 routes open
 * without the preview flag, V1 editor URLs redirect). Server-only, default OFF. ON while ARCHLOOM_CANVAS_DOCUMENT is not
 * `1` is a misconfiguration: treated as OFF, with one warning, so nobody is sent to a workspace that cannot load a canvas.
 */
export function canvasV2Rollout(): boolean {
  if (process.env.ARCHLOOM_CANVAS_V2_ROLLOUT !== 'enabled') return false;
  if (canvasDocument()) return true;
  if (!rolloutWarned) { rolloutWarned = true; console.warn('ARCHLOOM_CANVAS_V2_ROLLOUT=enabled is ignored: ARCHLOOM_CANVAS_DOCUMENT is not 1. V1 editor URLs are not redirected.'); }
  return false;
}

export type Query = Record<string, string | string[] | undefined>;
/** The Canvas V2 address for an old editor URL (/editor, /ui-v2/editor), the same project and query (redirected with 307). */
export function canvasV2Path(projectId: string | undefined, query: Query): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) for (const one of [value ?? []].flat()) search.append(key, one);
  const path = workspacePath(projectId);
  return search.size ? `${path}?${search}` : path;
}

/** The simple workspace routes: / for the projects, /p/<projectId> for one project. */
export const workspacePath = (projectId?: string) => projectId === undefined ? '/' : `/p/${encodeURIComponent(projectId)}`;
