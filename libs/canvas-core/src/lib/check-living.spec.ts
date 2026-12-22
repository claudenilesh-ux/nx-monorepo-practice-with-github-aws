// V3.01 LI-2/LI-3/LI-5 (spec 01 §4.2, 03 §3, 04 §8): the AI state adapter, the haptic map and
// the personal Home's data.
import assert from "node:assert/strict";
import { RECEIVING_MS, SUCCESS_MS, aiState, aiStatus, scenesReady, type AiSnapshot } from "./living";
import { HAPTIC_MAP, createHaptics, type HapticEvent } from "./haptics";
import { DEFAULT_PREFS, coverSeed, dropsResume, emphasisWord, greeting, prefsStore, quizzesOf, relativeDay, resumeStore, subjectCounts, subjectOf, type KV } from "./personal";
import { STORY_LABEL, type Msg } from "./session";

const snap = (busy: boolean, ...messages: Msg[]): AiSnapshot => ({ busy, messages });
const ask: Msg = { role: "user", text: "How does a CDN cache work?" };
const story: Msg = { role: "user", text: `${STORY_LABEL}How a CDN works` };
const part = { kind: "p", text: "A CDN keeps copies." } as never;

describe("aiState (spec 01 §4.2): every row from real session state", () => {
  test("idle: no request, nothing in flight", () => assert.equal(aiState(snap(false)), "idle"));
  test("receiving: ask() pushed the question, busy, under 650 ms with no line", () => assert.equal(aiState(snap(true, ask, { role: "tutor", text: "" }), 100), "receiving"));
  test("waiting: still no line after 650 ms (a visual settle, not progress)", () => assert.equal(aiState(snap(true, ask, { role: "tutor", text: "" }), RECEIVING_MS + 1), "waiting"));
  test("streaming: a part arrived", () => assert.equal(aiState(snap(true, ask, { role: "tutor", text: "", parts: [part] }), 50), "streaming"));
  test("generating: a story staged its first step", () => assert.equal(aiState(snap(true, story, { role: "tutor", text: "Step one", lesson: "k1" }), 5000), "generating"));
  test("story before its first step is waiting, not generating", () => assert.equal(aiState(snap(true, story, { role: "tutor", text: "" }), 5000), "waiting"));
  test("success: parts and no problem, then idle after the knot", () => {
    const s = snap(false, ask, { role: "tutor", text: "", parts: [part] });
    assert.equal(aiState(s, 10), "success");
    assert.equal(aiState(s, SUCCESS_MS + 1), "idle");
  });
  test("success for a story only on reply.ready", () => {
    assert.equal(aiState(snap(false, story, { role: "tutor", text: "x", lesson: "k", ready: true }), 10), "success");
  });
  test("interrupted: Stop with nothing yet (no error colour)", () => assert.equal(aiState(snap(false, ask, { role: "tutor", text: "Stopped.", error: true }), 10), "interrupted"));
  test("interrupted: Stop after some parts", () => assert.equal(aiState(snap(false, ask, { role: "tutor", text: "", parts: [part] }, { role: "note", text: "Stopped.", error: true }), 10), "interrupted"));
  test("failed: connection lost with no parts", () => assert.equal(aiState(snap(false, ask, { role: "tutor", text: "Connection lost. Please ask again.", error: true }), 10), "failed"));
  test("failed: a problem after parts is not success", () => assert.equal(aiState(snap(false, ask, { role: "tutor", text: "", parts: [part] }, { role: "note", text: "Connection lost. Please ask again.", error: true }), 9999), "failed"));
  test("failed stays until the next request", () => assert.equal(aiState(snap(false, ask, { role: "tutor", text: "x", error: true })), "failed"));
  test("the next request leaves failed", () => assert.equal(aiState(snap(true, ask, { role: "tutor", text: "x", error: true }, ask, { role: "tutor", text: "" }), 10), "receiving"));
  test("status text states facts only", () => {
    assert.equal(aiStatus("streaming"), "Answering");
    assert.equal(aiStatus("success"), "Done");
    assert.equal(aiStatus("interrupted"), "Stopped");
    assert.equal(aiStatus("idle"), "");
    const s = snap(true, story, { role: "tutor", text: "First\n\n## Edge\n\nSecond", lesson: "k" });
    assert.equal(scenesReady(s), 2);
    assert.equal(aiStatus("generating", s), "2 scenes ready");
  });
});

describe("haptic map (spec 03 §3)", () => {
  test("closed list: exactly the approved events", () => {
    assert.deepEqual(Object.keys(HAPTIC_MAP).sort(), ([
      "signin.continue", "signin.codeDigit", "signin.sessionCreated", "signin.codeRejected", "chat.send", "chat.typing", "chat.stop", "chat.answerComplete", "chat.failed", "chat.streamedPart",
      "quiz.correct", "quiz.wrong", "story.create", "story.sceneArrived", "story.ready", "board.sceneStep", "studio.preview", "studio.previewLosses", "studio.applySaved", "studio.applyFailed",
      "background.autosave", "settings.change", "projects.refreshThreshold",
    ] as HapticEvent[]).sort());
  });
  test("never per keystroke, code digit, streamed part, scene or autosave", () => {
    for (const e of ["signin.codeDigit", "chat.typing", "chat.streamedPart", "story.sceneArrived", "background.autosave"] as HapticEvent[]) assert.equal(HAPTIC_MAP[e], null, e);
  });
  test("one haptic per quiz answer and per Apply; gate, throttle and errors", () => {
    let t = 0; const felt: string[] = []; let on = true;
    const h = createHaptics({ enabled: () => on, foreground: () => true, supported: true, now: () => t }, (k) => { felt.push(k); });
    assert.equal(h("quiz.correct"), "success"); assert.deepEqual(felt, ["success"]);
    t += 100; assert.equal(h("quiz.wrong"), null, "throttled within 150 ms");
    t += 200; h("studio.applySaved"); assert.deepEqual(felt, ["success", "success"]);
    t += 200; on = false; assert.equal(h("chat.send"), null, "setting off silences all");
    const off = createHaptics({ enabled: () => true, foreground: () => true, supported: false }, () => { throw new Error("no"); });
    assert.equal(off("chat.send"), null, "web / Android: never called");
    let errors = 0; const bad = createHaptics({ enabled: () => true, foreground: () => true, supported: true }, () => { throw new Error("native"); }, () => errors++);
    assert.doesNotThrow(() => bad("chat.send")); assert.equal(errors, 1);
  });
});

describe("personal Home data (spec 04 §8)", () => {
  test("greeting by hour, with and without a name", () => {
    assert.deepEqual(greeting(new Date(2026, 11, 18, 9), "Mira Chen"), { day: "Friday morning", lead: "Good morning,", name: "Mira." });
    assert.deepEqual(greeting(new Date(2026, 11, 16, 20), ""), { day: "Wednesday evening", lead: "Good evening.", name: undefined });
    assert.equal(greeting(new Date(2026, 11, 16, 14), "Mira", false).name, undefined, "Greet me by name off");
    assert.equal(greeting(new Date(2026, 11, 16, 14)).lead, "Good afternoon.");
  });
  test("subject table only", () => {
    assert.equal(subjectOf("How a web page loads"), "systems");
    assert.equal(subjectOf("Why bees matter"), "nature");
    assert.equal(subjectOf("Photosynthesis for kids"), "science");
    assert.equal(subjectOf("My notes"), undefined);
    assert.deepEqual(subjectCounts(["Instagram system design", "How a web page loads", "Why bees matter", "Photosynthesis for kids", "Notes"]),
      [{ subject: "systems", label: "Systems", count: 2 }, { subject: "nature", label: "Nature", count: 1 }, { subject: "science", label: "Science", count: 1 }]);
  });
  test("cover seed stable per project, changes on rename", () => {
    assert.equal(coverSeed("p1", "Bees"), coverSeed("p1", "Bees"));
    assert.notEqual(coverSeed("p1", "Bees"), coverSeed("p1", "Wasps"));
    assert.notEqual(coverSeed("p1", "Bees"), coverSeed("p2", "Bees"));
  });
  test("resume record: written per user, cleared on sign-out or toggle, dropped on 403/404", async () => {
    const m = new Map<string, string>(); const kv: KV = { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v), remove: (k) => void m.delete(k) };
    const store = resumeStore(kv), r = { projectId: "p1", title: "Why bees matter", scene: 2, scenes: 5, at: "2026-12-18T09:00:00Z" };
    await store.write("u1", r);
    assert.deepEqual(await store.read("u1"), r);
    assert.equal(await store.read("u2"), null, "another user never sees it");
    await store.clear("u1"); assert.equal(await store.read("u1"), null);
    m.set("archloom:resume:u1", "{bad"); assert.equal(await store.read("u1"), null);
    assert.ok(dropsResume(403) && dropsResume(404) && !dropsResume(500));
  });
  test("preferences default and persist per user", async () => {
    const m = new Map<string, string>(); const kv: KV = { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v), remove: (k) => void m.delete(k) };
    const p = prefsStore(kv);
    assert.deepEqual(await p.read("u1"), DEFAULT_PREFS);
    await p.write("u1", { ...DEFAULT_PREFS, greetByName: false });
    assert.equal((await p.read("u1")).greetByName, false);
  });
  test("values left by the removed animated backdrop and Motion setting are ignored and cleaned", async () => {
    const m = new Map<string, string>(); const kv: KV = { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v), remove: (k) => void m.delete(k) };
    m.set("archloom:animated-background", "false");
    m.set("archloom:prefs:u1", JSON.stringify({ motion: "minimal", haptics: false, greetByName: false, resume: true, animatedBackground: false }));
    const p = prefsStore(kv), read = await p.read("u1");
    assert.deepEqual(read, { haptics: false, greetByName: false, resume: true }, "the other choices are kept");
    assert.equal(m.has("archloom:animated-background"), false);
    await p.write("u1", read);
    assert.equal(m.get("archloom:prefs:u1")!.includes("animatedBackground"), false);
    assert.equal(m.get("archloom:prefs:u1")!.includes("motion"), false);
  });
  test("relative day and quiz parts", () => {
    const now = new Date(2026, 11, 18, 10);
    assert.equal(relativeDay(new Date(2026, 11, 17, 8).toISOString(), now), "yesterday");
    assert.equal(relativeDay(new Date(2026, 11, 10, 8).toISOString(), now), "10 Dec");
    const q = { kind: "quiz", q: "Where does a CDN usually answer a repeat request from?", options: ["The origin server, every time", "The edge server closest to you", "Your browser's DNS resolver"], answer: 1 } as const;
    assert.equal(quizzesOf([part, q as never]).length, 1);
    assert.equal(emphasisWord(q as never), "request");
  });
});
