/**
 * V2.03C-U1: the service's canvas document check (U1.12 in-process half; the compiled run is in the spec's evidence)
 * and the dependency rules of option A (U1-Q3): canvas-core only through its entry point, no rendering package.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { CANVAS_LIMITS, KAFKA, compileLesson, upgradeToFormat2, type CanvasDocument, type CanvasDocument2 } from '../../../libs/canvas-core/src';
import { canvasFingerprint, checkCanvasDocument, validateCanvasEnvelope } from './canvas-document';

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
    expect(checkCanvasDocument({ ...kafka(), format: 3 })).toEqual({ ok: false, status: 503, reason: 'FORMAT_TOO_NEW', at: 'format' });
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

function kafka2(): CanvasDocument2 {
  const up = upgradeToFormat2(kafka());
  if (!up.ok) throw new Error('fixture did not upgrade');
  return up.document;
}
const sha = (text: string) => createHash('sha256').update(text).digest('hex');

describe('C2a.3 formats 1 and 2 (contract rev 3 §9.3)', () => {
  it('T-M4-1 golden hash: an old client body gives the exact text and request hash of the code at 6172140', () => {
    // fixtures/canvas-format1-golden.json and both digests were produced by running 6172140's own canvas-document.ts and
    // canvas-core (esbuild bundle of `git archive 6172140`) on the compiled Kafka lesson, keys reversed
    const body = JSON.parse(readFileSync(join(__dirname, 'fixtures/canvas-format1-golden.json'), 'utf8'));
    const r = checkCanvasDocument(body);
    if (!r.ok) throw new Error(JSON.stringify(r));
    expect(sha(r.text)).toBe('3de627a8df6514084840e1be531867d6b891b9ef7a6ff654d5b39f3a76f90081');
    const request = { operationId: '0b6c7f1e-3a52-4c1d-9e7a-5f2d8c4b1a90', expectedRevision: 7 };
    const golden = '23312f23fbf0cc892df5b99a67205e89c0b0494e38efc30c63a905fedbb82aa2';
    expect(canvasFingerprint('user_golden1', '3f9a2b6c-1d4e-4f80-a7b2-9c5d0e1f2a3b', request, r.text)).toBe(golden);
    // the envelope the route hands over (schemaVersion 1) hashes the same; format 2 of the same operation does not
    const envelope = { ...request, schemaVersion: 1 as const };
    expect(canvasFingerprint('user_golden1', '3f9a2b6c-1d4e-4f80-a7b2-9c5d0e1f2a3b', envelope, r.text)).toBe(golden);
    expect(canvasFingerprint('user_golden1', '3f9a2b6c-1d4e-4f80-a7b2-9c5d0e1f2a3b', { ...request, schemaVersion: 2 }, r.text)).not.toBe(golden);
  });

  it('reads the document at the envelope format: format 2 in envelope 2, canonical and stable', () => {
    const r = checkCanvasDocument(JSON.parse(JSON.stringify(kafka2())), undefined, 2);
    if (!r.ok) throw new Error(JSON.stringify(r));
    expect(r.document.format).toBe(2);
    expect(r.text).toBe(JSON.stringify(r.document));
    expect(checkCanvasDocument(JSON.parse(r.text), undefined, 2)).toEqual(r);
  });

  it('steps 4-6: format above 2 is 503 first; a format other than the envelope, or a refusal, is 422; text over 4 MiB is 413', () => {
    for (const env of [1, 2] as const) {
      expect(checkCanvasDocument({ ...kafka(), format: 3 }, undefined, env)).toEqual({ ok: false, status: 503, reason: 'FORMAT_TOO_NEW', at: 'format' });
      expect(checkCanvasDocument({ ...kafka(), format: 3, bogus: 1 }, undefined, env)).toMatchObject({ status: 503 });
    }
    expect(checkCanvasDocument(kafka2(), undefined, 1)).toEqual({ ok: false, status: 422, reason: 'INVALID_DOCUMENT', at: 'format' });
    expect(checkCanvasDocument(kafka(), undefined, 2)).toEqual({ ok: false, status: 422, reason: 'INVALID_DOCUMENT', at: 'format' });
    // a validator refusal under envelope 2 is the format-2 reader's own reason and path
    const bad = kafka2(); bad.elements[0].x = Number.NaN;
    expect(checkCanvasDocument(bad, undefined, 2)).toMatchObject({ ok: false, status: 422, reason: 'INVALID_NUMBER', at: 'elements[0].x' });
    // anything without an integer format keeps exactly today's reason under envelope 1
    for (const v of [null, [], {}, { ...kafka(), format: '1' }, { ...kafka(), format: 1.5 }]) {
      expect(checkCanvasDocument(v, undefined, 1)).toMatchObject({ ok: false, status: 422 });
    }
    expect(checkCanvasDocument(kafka2(), CANVAS_LIMITS.bytes + 1, 2)).toEqual({ ok: false, status: 413, reason: 'BODY_TOO_LARGE' });
    // step 6 under envelope 2: the canonical format-2 text over 4 MiB
    const big = kafka2(), text = big.elements.find((e) => e.type === 'text');
    if (!text) throw new Error('fixture has no text');
    for (let i = 0; i < 360; i++) big.elements.push({ ...text, id: `big${i}`, text: 'x'.repeat(12_000), of: undefined, made: undefined });
    expect(checkCanvasDocument(big, undefined, 2)).toEqual({ ok: false, status: 413, reason: 'BODY_TOO_LARGE' });
  });

  it('the envelope accepts schemaVersion 1 and 2 only, exactly', () => {
    const base = { operationId: '0b6c7f1e-3a52-4c1d-9e7a-5f2d8c4b1a90', expectedRevision: 0, document: {} };
    expect(validateCanvasEnvelope({ ...base, schemaVersion: 1 })?.schemaVersion).toBe(1);
    expect(validateCanvasEnvelope({ ...base, schemaVersion: 2 })?.schemaVersion).toBe(2);
    for (const v of [0, 3, '1', '2', 1.0000001, null, undefined]) expect(validateCanvasEnvelope({ ...base, schemaVersion: v })).toBeUndefined();
  });
});
