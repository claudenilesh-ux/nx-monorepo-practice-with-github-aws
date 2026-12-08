/**
 * V2.03C-U1: the service's canvas document check (U1.12 in-process half; the compiled run is in the spec's evidence)
 * and the dependency rules of option A (U1-Q3): canvas-core only through its entry point, no rendering package.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { CANVAS_LIMITS, KAFKA, compileLesson, type CanvasDocument } from '../../../libs/canvas-core/src';
import { checkCanvasDocument } from './canvas-document';

const got = <T>(v: T | null | undefined): T => { if (v == null) throw new Error('expected a value'); return v; };

function kafka(): CanvasDocument {
  const { steps, ...board } = KAFKA, c = compileLesson({ key: 'kafka', header: { board }, steps });
  if (!c.ok) throw new Error('fixture did not compile');
  return { format: 1, elements: c.elements, frames: c.frames, lessons: [c.lesson] };
}

describe('checkCanvasDocument', () => {
  it('accepts a compiled lesson and returns the text to store, measured in UTF-8 bytes', () => {
    const r = checkCanvasDocument(JSON.parse(JSON.stringify(kafka())));
    if (!r.ok) throw new Error(JSON.stringify(r));
    expect(r.document.elements).toHaveLength(50);
    expect(r.bytes).toBe(Buffer.byteLength(r.text, 'utf8'));
    expect(checkCanvasDocument(JSON.parse(r.text))).toEqual(r); // stable: what is stored checks the same
  });

  it('refuses with the canvas-core reason and where: 422 invalid, 503 newer format, 413 too large', () => {
    const bad = kafka();
    bad.elements[0].x = Number.POSITIVE_INFINITY;
    expect(checkCanvasDocument(bad)).toEqual({ ok: false, status: 422, reason: 'INVALID_NUMBER', at: 'elements[0].x' });
    expect(checkCanvasDocument({ ...kafka(), format: 2 })).toMatchObject({ ok: false, status: 503, reason: 'FORMAT_TOO_NEW' });
    expect(checkCanvasDocument(kafka(), CANVAS_LIMITS.bytes + 1)).toEqual({ ok: false, status: 413, reason: 'BODY_TOO_LARGE' });
    const big = kafka(), text = got(big.elements.find((e) => e.type === 'text'));
    for (let i = 0; i < 360; i++) big.elements.push({ ...text, id: `big${i}`, text: 'x'.repeat(12_000), of: undefined, made: undefined });
    expect(checkCanvasDocument(big)).toEqual({ ok: false, status: 413, reason: 'BODY_TOO_LARGE' });
  });

  it('imports canvas-core only through its entry point, and no rendering package (option A)', () => {
    const dir = __dirname, files = readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.endsWith('.spec.ts'));
    const imports = files.flatMap((f) => [...readFileSync(join(dir, f), 'utf8').matchAll(/from\s+'([^']+)'/g)].map((m) => [f, m[1]]));
    const canvas = imports.filter(([, s]) => /libs\/canvas-/.test(s));
    expect(canvas.length).toBeGreaterThan(0); // U3: canvas-document, canvas-store and canvas-routes
    expect(canvas.filter(([, s]) => s !== '../../../libs/canvas-core/src')).toEqual([]);
    expect(imports.filter(([, s]) => /canvas-(web|react)|^react|react-dom/.test(s))).toEqual([]);
  });
});
