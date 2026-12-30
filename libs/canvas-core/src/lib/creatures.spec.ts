import { ACTIONS, COATS, FEELINGS, FINISHES, GLASSES, HATS, KINDS, NECKS, OUTFITS, PRINTS, beast, creatureOf, critter, portrait } from "./creatures";
import { LAND_NAMES, air, land, landTones } from "./lands";
import { brush, tonesOf } from "./staging";

// a surface that only checks what it is handed: a bad number or colour would draw nothing, or stop the phone
const CALLS = ["save", "restore", "translate", "scale", "rotate", "clip", "beginPath", "closePath", "moveTo", "lineTo", "quadraticCurveTo", "arc", "stroke", "fill", "setLineDash", "fillText"];
function surface() {
  const bad: string[] = []; let calls = 0, open = 0;
  const c = new Proxy({ globalAlpha: 1 } as Record<string, unknown>, {
    get: (o, k: string) => k in o ? o[k] : k === "createLinearGradient" ? () => ({ addColorStop: (_: number, col: string) => { if (!/^#[0-9a-f]{6}$/i.test(col)) bad.push(col); } }) : k === "measureText" ? () => ({ width: 40 }) : (...a: unknown[]) => {
      calls++; if (k === "save") open++; if (k === "restore") open--; if (!CALLS.includes(k)) bad.push(`not on every surface: ${k}`); for (const v of a) if (typeof v === "number" && !Number.isFinite(v)) bad.push(`${k} ${v}`);
    },
    set: (o, k: string, v) => { if (/Style$/.test(k) && typeof v === "string" && !/^(#[0-9a-f]{6}|rgba\([\d.,]+\))$/i.test(v)) bad.push(`${k} ${v}`); o[k] = v; return true; },
  });
  const pen = { fonts: { sans: "sans" }, path: (d: string) => { if (/NaN|undefined|Infinity/.test(d)) bad.push(d); return d; } };
  return { b: brush(c as never, pen as never), bad, calls: () => calls, open: () => open };
}

describe("animals and robots (V3.07)", () => {
  it.each(KINDS)("draws a %s in every feeling, action, finish and coat", (kind) => {
    const s = surface();
    for (const finish of FINISHES) for (const pattern of COATS) for (const mood of FEELINGS) portrait(s.b, creatureOf({ kind, finish, pattern }), { mood, sec: 1.3 });
    for (const finish of FINISHES) for (const act of ACTIONS) for (const back of [false, true]) critter(s.b, creatureOf({ kind, finish }), { act, back, sec: 0.7, mood: "happy" });
    for (const pattern of COATS) for (const go of [false, true]) beast(s.b, creatureOf({ kind, pattern, outfit: "blanket" }), { go, sec: 0.7 });
    expect(s.bad).toEqual([]); expect(s.open()).toBe(0); expect(s.calls()).toBeGreaterThan(1000);
  });
  it.each(KINDS)("dresses a %s in everything there is", (kind) => {
    const s = surface();
    for (const print of PRINTS) for (const r of [...HATS.map((hat) => ({ hat })), ...GLASSES.map((glasses) => ({ glasses })), ...NECKS.map((neck) => ({ neck })), ...OUTFITS.map((outfit) => ({ outfit }))]) { const c = creatureOf({ kind, print, ...r }); portrait(s.b, c, { sec: 2 }); critter(s.b, c, { sec: 2 }); }
    expect(s.bad).toEqual([]); expect(s.open()).toBe(0);
  });
  it.each(LAND_NAMES)("draws the %s, by day and by night, never twice the same", (name) => {
    const drawn = new Set<string>();
    for (const seed of [0, 3, 525898, 999999]) for (const night of [false, true]) { const s = surface(), T = landTones(name, tonesOf(seed, night)), paths: string[] = []; s.b.pen.path = (d: string) => { paths.push(d); return d; }; land(s.b, name, T, { seed }); for (const sec of [0, 3.7, 60]) air(s.b, name, T, 700, 1700, sec); expect(paths.filter((d) => /NaN|undefined/.test(d))).toEqual([]); expect(s.bad).toEqual([]); expect(s.open()).toBe(0); drawn.add(`${night} ${paths.join("")}`); }
    expect(drawn.size).toBe(8);
  });
  it("makes an unsafe recipe safe", () => {
    for (const v of [null, undefined, 7, "cat", [], { kind: "dragon", coat: "red", eye: "url(#x)", hat: "<svg>", outfitColor: "#12345", mark: 5 }]) expect(creatureOf(v)).toEqual(creatureOf({ kind: "cat" }));
    expect(creatureOf({ kind: "camel", coat: "#ABCDEF", extra: "alert(1)" })).toEqual({ ...creatureOf({ kind: "camel" }), coat: "#abcdef" });
  });
});
