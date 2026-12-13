// C2b: the one read of a story's scenes for the Creator Studio (storyboard, timeline, inspector). Derived from the
// document on every call: nothing here is stored, so it can never disagree with the document. A scene is one page
// (frame) of the story's film; its times come from the film's shots. C2a: `id` is the scene's stable id (its frame id);
// `index` is position only. requestedMs: the scene's requested duration; effective: the seconds it plays (0: never shown)
import type { AnyCanvasDocument, CanvasElement, Frame } from "./document";
import { filmOf, type Film } from "./timeline";
import { ownerOf } from "./board";

export type SceneInfo = { id: string; index: number; title: string; start: number; end: number; requestedMs?: number; effective: number; frame: Frame };
export type StoryInfo = { key: string; title: string; held: boolean };

// every story of the document, oldest first (a story is a `lessons[]` entry with at least one frame)
export function storiesOf(doc: AnyCanvasDocument): StoryInfo[] {
  return doc.lessons.flatMap((l) => { const f = doc.frames.find((x) => x.lesson === l.key); return f ? [{ key: l.key, title: f.title || "Untitled story", held: !!l.held }] : []; });
}

// the scenes of story `key` in film order, with derived start/end seconds. A page the camera never visits gets no time
// of its own (start = end = where the next visited page starts). film: pass one already made to avoid a second build
export function scenesOf(doc: AnyCanvasDocument, key: string, film: Film | undefined = filmOf(doc, key)): SceneInfo[] {
  const frames = doc.frames.filter((f) => f.lesson === key);
  if (!film || !frames.length) return [];
  const first = frames.map((fr) => film.shots.find((s) => (doc.format === 2 && s.frame ? s.frame === fr.id : s.rect.x === fr.x && s.rect.y === fr.y))?.at); // format 1: by place, as before
  let end = film.duration;
  const out: SceneInfo[] = [];
  for (let i = frames.length - 1; i >= 0; i--) {
    const start = first[i] ?? end;
    out.unshift({ id: frames[i].id, index: i, title: headline(doc, key, frames[i]) || `Scene ${i + 1}`, start, end, ...(frames[i].durationMs !== undefined && { requestedMs: frames[i].durationMs }), effective: end - start, frame: frames[i] });
    end = start;
  }
  return out;
}

// a scene's title: a scene card's headline when the page has one, else its biggest words (frames of one story all carry
// the story's title). First line, at most 48 characters
function headline(doc: AnyCanvasDocument, key: string, f: Frame): string {
  const inside = (e: CanvasElement) => { const cx = e.x + e.w / 2, cy = e.y + e.h / 2; return cx >= f.x && cx <= f.x + f.w && cy >= f.y && cy <= f.y + f.h; };
  const mine = doc.elements.filter((e) => e.of?.[0] === key && inside(e)), owners = new Set(mine.map((e) => e.of?.[1]));
  const scene = doc.lessons.find((l) => l.key === key)?.items.find((i) => i.type === "scene" && owners.has(ownerOf(i)));
  const words = scene?.type === "scene" ? scene.head : mine.filter((e) => e.type === "text" && e.text?.trim()).sort((a, b) => (b.size ?? 0) - (a.size ?? 0) || a.y - b.y)[0]?.text ?? "";
  const line = words.trim().split("\n")[0].trim();
  return line.length > 48 ? `${line.slice(0, 47)}…` : line;
}

// the scene on screen at time t (the last one started by t)
export const sceneIndexAt = (scenes: SceneInfo[], t: number) => { let i = 0; scenes.forEach((s, n) => { if (s.start <= t && s.end > s.start) i = n; }); return i; };
