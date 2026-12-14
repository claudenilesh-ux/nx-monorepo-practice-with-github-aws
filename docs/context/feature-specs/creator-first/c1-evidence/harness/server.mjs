// C1 harness mock (stdlib only): serves the harness and fakes the canvas, chat and tutor routes. Every request is
// logged to requests.log (method, path, fixture). No database, no Clerk, no AI provider.
import { createServer } from "node:http";
import { readFileSync, appendFileSync, writeFileSync } from "node:fs";
const DIR = new URL(".", import.meta.url).pathname, LOG = DIR + "requests.log";
appendFileSync(LOG, "=== restart\n");
let fixture = "empty", canvasRev = 0, chatRev = 0, chatDoc = null;
const json = (res, status, body) => { res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(body)); };
const lines = (res, objs, delay = 120) => { res.writeHead(200, { "content-type": "application/x-ndjson" }); let i = 0; const t = setInterval(() => { if (i >= objs.length) { clearInterval(t); res.end(); return; } res.write(JSON.stringify(objs[i++]) + "\n"); }, delay); };
const STORY = [
  { board: { style: "whiteboard", title: "Kafka", subtitle: "A post office for events" } },
  { say: "The producer writes each event.", add: [{ id: "producer", type: "box", at: 0, title: "Producer", sub: "writes events", icon: "pen" }] },
  { say: "The broker stores them in order.", add: [{ id: "broker", type: "box", at: 1, title: "Broker", sub: "keeps the log", icon: "box" }, { type: "link", from: "producer", to: "broker", label: "publish" }] },
  { say: "The consumer reads at its own pace.", add: [{ id: "consumer", type: "box", at: 2, title: "Consumer", sub: "reads later", icon: "eye" }, { type: "link", from: "broker", to: "consumer", label: "poll" }] },
  { say: "Writing and reading are apart.", add: [{ type: "footer", text: "Storage and reading are decoupled." }] },
];
const ANSWER = [{ h: "Kafka in one minute" }, { p: "Kafka is a **durable log**: producers append events, consumers read them later at their own pace." },
  { list: ["Producers write", "Brokers store in order", "Consumers pull"], ordered: true }];
createServer(async (req, res) => {
  const url = new URL(req.url, "http://x"), p = url.pathname;
  let body = ""; for await (const c of req) body += c;
  if (p === "/__fixture") { fixture = url.searchParams.get("f") ?? "empty"; if (fixture !== "keep") { canvasRev = 0; chatRev = 0; chatDoc = null; } appendFileSync(LOG, `--- fixture ${fixture}\n`); return json(res, 200, { fixture }); }
  if (p.startsWith("/api/")) appendFileSync(LOG, `${req.method} ${p} [${fixture}]${body ? ` ${body.length}B` : ""}\n`);
  if (p.endsWith("/canvas") && req.method === "GET") {
    if (fixture === "invalid") return json(res, 503, { error: { code: "CANVAS_UNAVAILABLE", message: "Canvas storage is unavailable" } }); // as diagram-service answers an invalid stored canvas (R16, d15)
    if (fixture === "future") return json(res, 200, { schemaVersion: 1, revision: 4, document: { format: 2, elements: [], frames: [], lessons: [] }, updatedAt: "2026-12-09T10:00:00.000Z", authority: { state: "CANVAS", writable: true } });
    if (canvasRev === 0) return json(res, 200, { schemaVersion: 1, revision: 0, document: { format: 1, elements: [], frames: [], lessons: [] }, updatedAt: null, authority: { state: "NEW", writable: true } });
    return json(res, 200, { schemaVersion: 1, revision: canvasRev, document: globalThis.saved, updatedAt: new Date().toISOString(), authority: { state: "CANVAS", writable: true } });
  }
  if (p.endsWith("/canvas") && req.method === "PUT") { const b = JSON.parse(body); globalThis.saved = b.document; canvasRev = b.expectedRevision + 1; return json(res, 200, { operationId: b.operationId, revision: canvasRev, updatedAt: new Date().toISOString() }); }
  if (p.endsWith("/canvas/versions")) return json(res, 200, { versions: [] });
  if (p.endsWith("/board/chat") && req.method === "GET") return json(res, 200, chatRev ? { schemaVersion: 1, revision: chatRev, document: chatDoc, updatedAt: new Date().toISOString() } : { schemaVersion: 1, revision: 0, document: null, updatedAt: null });
  if (p.endsWith("/board/chat") && req.method === "PUT") { const b = JSON.parse(body); chatDoc = b.document; chatRev = b.expectedRevision + 1; return json(res, 200, { operationId: b.operationId, revision: chatRev, updatedAt: new Date().toISOString() }); }
  if (p.endsWith("/tutor/answer")) return lines(res, ANSWER);
  if (p.endsWith("/tutor/lesson")) { const b = JSON.parse(body); appendFileSync(LOG, `    story keys: ${Object.keys(b).sort().join(",")}\n`); return lines(res, STORY, 250); }
  if (p.endsWith("/tutor/icons")) return json(res, 200, { pics: {} });
  if (p.startsWith("/api/")) return json(res, 404, { error: { code: "NOT_FOUND" } });
  const file = p === "/" ? "index.html" : p.slice(1);
  try { const data = readFileSync(DIR + file); res.writeHead(200, { "content-type": file.endsWith(".html") ? "text/html" : file.endsWith(".css") ? "text/css" : "text/javascript" }); res.end(data); }
  catch { res.writeHead(404); res.end(); }
}).listen(8766, "127.0.0.1", () => console.log("harness on 8766"));
