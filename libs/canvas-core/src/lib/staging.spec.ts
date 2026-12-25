import { brush, person, place, prop, routeMap, tonesOf, HAIRS, PLACE_NAMES, PROP_NAMES, WEARS, type Act, type Facing } from "./staging";

// a surface that only checks what it is handed: a bad number or colour would draw nothing, or stop the phone
function surface() {
  const bad: string[] = []; let calls = 0;
  const c = new Proxy({ globalAlpha: 1 } as Record<string, unknown>, {
    get: (o, k: string) => k in o ? o[k] : k === "createLinearGradient" ? () => ({ addColorStop: (_: number, col: string) => { if (!/^#[0-9a-f]{6}$/i.test(col)) bad.push(col); } }) : k === "measureText" ? () => ({ width: 40 }) : (...a: unknown[]) => { calls++; for (const v of a) if (typeof v === "number" && !Number.isFinite(v)) bad.push(`${k} ${v}`); },
    set: (o, k: string, v) => { if (/Style$/.test(k) && typeof v === "string" && !/^(#[0-9a-f]{6}|rgba\([\d.,]+\))$/i.test(v)) bad.push(`${k} ${v}`); o[k] = v; return true; },
  });
  const pen = { fonts: { sans: "sans" }, path: (d: string) => { if (/NaN|undefined/.test(d)) bad.push(d); return d; } };
  return { b: brush(c as never, pen as never), bad, calls: () => calls };
}

describe("the ready-made parts of a story (V3.06 stage 2)", () => {
  it.each([false, true])("draws every place and prop with sound numbers and colours (night: %s)", (night) => {
    for (const seed of [0, 3, 12, 999999]) { const s = surface(), T = tonesOf(seed, night); for (const n of PLACE_NAMES) place(s.b, n, T, { seed, signs: ["MILK"] }); for (const n of PROP_NAMES) prop(s.b, n, T, 1.7); routeMap(s.b, { rooms: [{ name: "A", x: 0, y: 0, w: 30, h: 20 }], route: [[10, 10], [50, 10], [50, 60]] }, T, 900, 0.5); expect(s.bad).toEqual([]); expect(s.calls()).toBeGreaterThan(500); }
  });
  it("draws every hair, outfit, side and action", () => {
    const s = surface(), T = tonesOf(5);
    for (const hair of HAIRS) for (const wear of WEARS) for (const view of ["front", "back", "side"] as Facing[]) for (const act of ["stand", "walk", "wave", "point", "hold", "think", "shrug"] as Act[]) person(s.b, { hair, wear, build: "woman", skin: "#c98a5e", hairColor: "#2c1f24", top: "#2f5d8c", legs: "#3a3f55", shoes: "#e8573f", bag: "#d98a2b", beard: true, glasses: true }, { view, act, sec: 1.3, holds: "cup", tones: T });
    expect(s.bad).toEqual([]);
  });
});
