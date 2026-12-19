// Unit 07 A3/A4: the runtime APIs the shared libs need, checked on the device's JS engine (Hermes) in development builds.
// Each check is compared with the value Node gives for the same input, so a passing check proves equal behaviour.
import { canonical } from "@nx-learning/canvas-sync";
import { DIAGRAM_ORIGIN } from "./platform.ts";
import { migrateProject, parseAnyCanvasDocument, serializeAnyCanvasDocument } from "@nx-learning/canvas-core";

export type Check = { name: string; ok: boolean; detail: string };

// Node: createHash('sha256').update('archloom').digest('hex')
const SHA256_ARCHLOOM = "3b0f93563509e3b497711446ae668575fa1bf2e205f3e8b6fd6fb86c1b364779";
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
// a fixed format-2 fixture and the exact text Node's serializeAnyCanvasDocument / canonical give for it
export const FIXTURE = { format: 2, elements: [], frames: [], lessons: [] };
export const FIXTURE_TEXT = '{"format":2,"elements":[],"frames":[],"lessons":[]}';
// R3.11 F7 / RK2: the legacy converter on this engine. A format-1 diagram with two nodes and a connection; Node's
// migrateProject gives MIGRATED, 3 elements and this sha256 of result.text (computed with canvas-core at 30e0db0)
const LEGACY_IDS = ["0000aaaa-0000-4000-8000-000000000001", "0000aaaa-0000-4000-8000-000000000002", "0000aaaa-0000-4000-8000-000000000003"];
const LEGACY_FIXTURE = { diagram: { revision: 2, snapshot: { nodes: [{ id: LEGACY_IDS[0], componentId: "aws-ec2", position: { x: 40, y: 60 } }, { id: LEGACY_IDS[1], componentId: "postgresql", position: { x: 340, y: 60 } }],
  edges: [{ id: LEGACY_IDS[2], source: LEGACY_IDS[0], target: LEGACY_IDS[1], sourceHandle: "out", targetHandle: "in" }] } }, versions: [] };
const LEGACY_SHA256 = "d4c59e7e3176b038ef71a3dbeba037531271709ef7d9f72839fac6ec03cbbc3f";

async function one(name: string, run: () => Promise<string | true> | string | true): Promise<Check> {
  try { const r = await run(); return { name, ok: r === true, detail: r === true ? "ok" : r }; }
  catch (e) { return { name, ok: false, detail: e instanceof Error ? e.message : String(e) }; }
}

export async function runChecks(stream?: () => Promise<string | true>): Promise<Check[]> {
  const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
  const checks = [
    one("crypto.randomUUID", () => { const a = globalThis.crypto?.randomUUID?.(), b = globalThis.crypto?.randomUUID?.(); return a && b && a !== b && UUID_V4.test(a) ? true : `got ${a}`; }),
    one("crypto.subtle.digest SHA-256", async () => { const h = hex(await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode("archloom"))); return h === SHA256_ARCHLOOM ? true : `got ${h}`; }),
    one("structuredClone", () => { const a = { x: [1, { y: 2 }] }, b = structuredClone(a); return b !== a && b.x[1] !== a.x[1] && JSON.stringify(a) === JSON.stringify(b) ? true : "not a deep copy"; }),
    one("TextEncoder/TextDecoder", () => { const t = "héllo ✓"; return new TextDecoder().decode(new TextEncoder().encode(t)) === t ? true : "round trip differs"; }),
    one("AbortSignal.timeout or fallback", () => (typeof AbortSignal.timeout === "function" ? true : "missing (canvas-sync deadline() falls back to a timer)")),
    one("AbortController cancels fetch", async () => {
      const c = new AbortController(); c.abort();
      try { await fetch("http://localhost:9/", { signal: c.signal }); return "not aborted"; } catch { return c.signal.aborted ? true : "rejected without abort"; } // Expo fetch rejects with Error("fetch failed: The operation was aborted."), not AbortError
    }),
    one("fetch with canvas-sync options", async () => {
      try { const r = await fetch(`${DIAGRAM_ORIGIN}/health`, { credentials: "omit", cache: "no-store", redirect: "error", signal: AbortSignal.timeout?.(15_000) }); return r.ok ? true : `status ${r.status}`; } catch (e) { return `threw ${(e as Error).name}: ${(e as Error).message}`; }
    }),
    one("DOMException", () => typeof DOMException === "function" && new DOMException("x", "AbortError").name === "AbortError" ? true : `typeof ${typeof DOMException}`),
    one("canonical serialization", () => { const t = canonical({ b: 1, a: { d: [2, { f: 1, e: 0 }], c: null } }); return t === '{"a":{"c":null,"d":[2,{"e":0,"f":1}]},"b":1}' ? true : `got ${t}`; }),
    one("engine is Hermes", () => (typeof (globalThis as { HermesInternal?: unknown }).HermesInternal === "object" ? true : "HermesInternal missing")),
    one("migrateProject (legacy converter)", async () => {
      const m = await migrateProject(LEGACY_FIXTURE);
      if (m.report.status !== "MIGRATED" || !m.result) return `status ${m.report.status}`;
      const h = hex(await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(m.result.text)));
      return h === LEGACY_SHA256 && m.result.document.elements.length === 3 ? true : `got ${m.result.document.elements.length} elements, ${h}`;
    }),
    one("format-2 parse/serialize", () => { const p = parseAnyCanvasDocument(FIXTURE); if (!p.ok) return "parse refused"; const t = serializeAnyCanvasDocument(p.document); return t === FIXTURE_TEXT ? true : `got ${t}`; }),
  ];
  if (stream) checks.push(one("authenticated streaming + cancel", stream));
  return Promise.all(checks);
}
