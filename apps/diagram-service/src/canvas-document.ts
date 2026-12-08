/**
 * V2.03C-U1: the Diagram Service's check of the canonical canvas document (one per project). The rules are canvas-core's
 * own (`upgradeCanvasDocument`): the browser and this service run the same function, so they cannot disagree. This file
 * only maps the result to HTTP: 413 when the body is over the limit, 503 for a format newer than this service knows
 * (as the board does today), 422 with the reason code and path for anything else. The U3 routes call it; nothing does yet.
 */
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { CANVAS_LIMITS, upgradeCanvasDocument, type CanvasDocument, type CanvasReason } from '../../../libs/canvas-core/src';

export type CanvasCheck =
  | { ok: true; document: CanvasDocument; text: string; bytes: number }
  | { ok: false; status: 413 | 422 | 503; reason: CanvasReason | 'BODY_TOO_LARGE'; at?: string };

/** body: the parsed JSON; rawBytes: the request body's size as received, when known. `text` is what gets stored. */
export function checkCanvasDocument(body: unknown, rawBytes?: number): CanvasCheck {
  if (rawBytes !== undefined && rawBytes > CANVAS_LIMITS.bytes) return { ok: false, status: 413, reason: 'BODY_TOO_LARGE' };
  const parsed = upgradeCanvasDocument(body);
  if (parsed.ok === false) {
    const { reason, at } = parsed as { reason: CanvasReason; at: string };
    return { ok: false, status: reason === 'FORMAT_TOO_NEW' ? 503 : 422, reason, at };
  }
  const text = JSON.stringify(parsed.document), bytes = Buffer.byteLength(text, 'utf8');
  if (bytes > CANVAS_LIMITS.bytes) return { ok: false, status: 413, reason: 'BODY_TOO_LARGE' };
  return { ok: true, document: parsed.document, text, bytes };
}
