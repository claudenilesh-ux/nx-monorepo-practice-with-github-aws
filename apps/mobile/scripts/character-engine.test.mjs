// The phone runs the web's character engine file on a small stand-in for the browser (src/character-dom.ts): this checks
// that every part, feeling and sound still works there. Run: node --test apps/mobile/scripts/character-engine.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { browser, engine, listener } from "../src/character-dom.ts";

const source = readFileSync(new URL("../../next-app/public/characters/archloom-character.js", import.meta.url), "utf8");
new Function(...Object.keys(browser), source)(...Object.values(browser));
const her = () => { const el = new (engine())(); el.calm = { matches: false }; return el; };
const worn = (el) => new Set(el.shadowRoot.querySelectorAll("[data-v]").filter((n) => n.hasClass("on")).flatMap((n) => n.dataset.v.split(" ")));
const bad = (n) => Object.values(n.attrs).some((a) => /NaN|undefined|Infinity/.test(a)) || n.children.some(bad);

test("every part of the library can be put on, and she still moves", () => {
  const el = her();
  for (const [slot, names] of Object.entries(engine().parts)) for (const name of names) {
    el.look = { [slot]: name }; el.tick(0.016);
    if (name !== "none" && !["print-plain", "hat-flower"].includes(`${slot}-${name}`) && slot !== "print") assert.ok(worn(el).has(`${slot}-${name}`), `${slot}-${name}`);
    assert.ok(!bad(el.shadowRoot), `${slot}-${name} drew a bad number`);
  }
});

test("bad settings fall back instead of failing", () => {
  const el = her(); el.look = { hair: "nope", skin: "javascript:1", sign: "x".repeat(99) };
  assert.equal(el.look.hair, "waves"); assert.equal(el.look.skin, undefined); assert.equal(el.look.sign.length, 16);
});

test("a feeling moves her face", () => {
  const el = her(), mouth = () => el.shadowRoot.querySelectorAll("[id]").find((n) => n.id === "mLn").attrs.d;
  el.tick(0.016); const before = mouth(); el.emotion = "surprised"; for (let i = 0; i < 40; i++) el.tick(0.016);
  assert.notEqual(mouth(), before); assert.match(el.shadowRoot.querySelectorAll("[id]").find((n) => n.id === "t").textContent, /surprised/);
});

// a voice-like sound: pulses at 160 Hz through two resonances, 0.5 s on, 0.5 s silent
const RATE = 44100;
function voice(f1, f2, seconds) {
  const x = new Float32Array(RATE * seconds), reson = (f, bw) => { const r = Math.exp((-Math.PI * bw) / RATE), a = 2 * r * Math.cos((2 * Math.PI * f) / RATE), b = -r * r; let y1 = 0, y2 = 0; return (v) => { const y = v + a * y1 + b * y2; y2 = y1; y1 = y; return y; }; };
  const A = reson(f1, 90), B = reson(f2, 120); let top = 0;
  for (let i = 0; i < x.length; i++) { x[i] = Math.floor(i / RATE / 0.5) % 2 ? 0 : B(A(i % Math.round(RATE / 160) === 0 ? 1 : 0)); top = Math.max(top, Math.abs(x[i])); }
  return x.map((v) => (v / top) * 0.5);
}
async function heard(sound, size = 4096) {
  const l = listener(); let all = Promise.resolve();
  for (let i = 0; i < sound.length; i += size) all = l.hear(sound.slice(i, i + size), i / RATE);
  await all; return l.track;
}
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;

test("lip sync, piece by piece: the mouth opens on speech and closes on silence", async () => {
  const track = await heard(voice(750, 1200, 2)); // "ah"
  assert.ok(mean(track.open.slice(5, 22)) > 40, `open ${mean(track.open.slice(5, 22))}`);
  assert.ok(mean(track.open.slice(30, 48)) < 5); assert.ok(mean(track.level.slice(30, 48)) < 5);
  assert.ok(mean(track.open.slice(55, 72)) > 40);
});

test("lip sync, piece by piece: vowels read as they do from the whole file", async () => {
  const wide = {};
  for (const [name, f1, f2] of [["ee", 320, 2300], ["oo", 340, 850], ["ah", 750, 1200]]) {
    const sound = voice(f1, f2, 1), pieces = await heard(sound), whole = await engine().analyse(new browser.AudioBuffer(sound, RATE));
    for (const k of ["open", "wide"]) assert.ok(Math.abs(mean(pieces[k].slice(5, 22)) - mean(whole[k].slice(5, 22))) < 8, `${name} ${k}: ${mean(pieces[k].slice(5, 22))} vs ${mean(whole[k].slice(5, 22))}`);
    wide[name] = mean(pieces.wide.slice(5, 22));
  }
  assert.ok(wide.ee > wide.oo + 15, `${wide.ee} vs ${wide.oo}`);
});

test("lip sync keeps time when pieces come before the player starts, at a rate nobody told us", async () => {
  const slow = voice(750, 1200, 4).filter((_, i) => i % 2 === 0), size = 1897, l = listener(); let all, t = 0; // half of RATE
  for (let i = 0; i < slow.length; i += size) { t = Math.max(0, i / (RATE / 2) - 0.26); all = l.hear(slow.slice(i, i + size), t); }
  assert.ok(Math.abs(l.clock.currentTime - t) < 0.05, `${l.clock.currentTime} vs ${t}`);
  await all; const whole = await engine().analyse(new browser.AudioBuffer(slow, RATE / 2)), off = (k) => mean(whole.open.slice(100, 180).map((v, i) => Math.abs(v - (l.track.open[100 + i + k] ?? 0))));
  assert.ok(off(0) < 10 && off(0) < off(10) && off(0) < off(-10), `${off(-10)} ${off(0)} ${off(10)}`);
});

test("she speaks from the track, then rests", async () => {
  const el = her(), clock = { currentTime: 0 }; let stopped = 0;
  Object.assign(el, { track: await heard(voice(750, 1200, 1)), moods: [], mood: -1, t0: 0, ctx: clock, voice: { stop: () => { stopped++; } } }); el.state = "speaking";
  let open = 0; for (; clock.currentTime < 0.4; clock.currentTime += 0.016) { el.tick(0.016); open = Math.max(open, el.mouth); }
  assert.ok(open > 0.4, `mouth ${open}`);
  el.stop(); for (let i = 0; i < 40; i++) el.tick(0.016);
  assert.equal(stopped, 1); assert.equal(el.state, "idle"); assert.ok(el.mouth < 0.02);
});
