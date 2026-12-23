// Interactive characters, stage 1: they live in the canvas document, so save, history, versions and access control are
// the canvas's own. Nothing that changes the board may lose them, and a document without them stays byte for byte as it was.
import { CanvasSession, EMPTY_DOCUMENT } from "./canvas-session";
import { CHARACTER_CAST, CHARACTER_PARTS, characterReply, mixCharacters, type Character } from "./character";
import { parseAnyCanvasDocument, serializeAnyCanvasDocument, upgradeToFormat2, type AnyCanvasDocument } from "./document";
import { restoreArchitecture } from "./restore";

const made = (id: string, i = 0): Character => { const { say: _, ...c } = CHARACTER_CAST[i]; return { id, ...c }; };
const withCharacters = (characters: unknown, format: 1 | 2 = 2) => ({ format, elements: [], frames: [], lessons: [], characters });
const read = (v: unknown) => parseAnyCanvasDocument(v) as { ok: boolean; reason?: string; at?: string; document?: AnyCanvasDocument };
const open = (doc: unknown = { ...EMPTY_DOCUMENT, format: 2 }) => { const s = new CanvasSession({ endpoint: "", fetch: (async () => { throw new Error("no network"); }) as never }); expect(s.recover(doc as AnyCanvasDocument)).toBe(true); return s; };

describe("characters in the canvas document", () => {
  it("round-trips in both formats and leaves a document without characters unchanged", () => {
    for (const format of [1, 2] as const) {
      const r = read(withCharacters([made("a"), made("b", 2)], format));
      expect(r.ok).toBe(true);
      expect(read(JSON.parse(serializeAnyCanvasDocument(r.document as AnyCanvasDocument))).document).toEqual(r.document);
    }
    const plain = '{"format":2,"elements":[],"frames":[],"lessons":[]}';
    expect(serializeAnyCanvasDocument(JSON.parse(plain))).toBe(plain);
    expect(serializeAnyCanvasDocument(withCharacters([]) as never)).toBe(plain);
  });
  it("refuses anything that is not a known part, a plain colour or short text", () => {
    const bad = (change: (c: any) => void) => { const c = structuredClone(made("a")); change(c); return read(withCharacters([c])).reason; };
    expect(bad((c) => { c.look.hair = "mohawk"; })).toBe("UNSUPPORTED_KIND");
    expect(bad((c) => { c.look.hair = "toString"; })).toBe("UNSUPPORTED_KIND");
    expect(bad((c) => { c.look.top = "url(https://x.test/a)"; })).toBe("INVALID_DOCUMENT");
    expect(bad((c) => { c.bg = "red;}"; })).toBe("INVALID_DOCUMENT");
    expect(bad((c) => { c.look.sign = "x".repeat(17); })).toBe("LIMIT_EXCEEDED");
    expect(bad((c) => { c.name = "  "; })).toBe("INVALID_TEXT");
    expect(bad((c) => { c.svg = "<svg/>"; })).toBe("UNKNOWN_FIELD");
    expect(bad((c) => { delete c.look.pose; })).toBe("INVALID_DOCUMENT");
    expect(read(withCharacters([made("a"), made("a")])).reason).toBe("DUPLICATE_ID");
    expect(read(withCharacters(Array.from({ length: 41 }, (_, i) => made(`c${i}`)))).reason).toBe("LIMIT_EXCEEDED");
  });
  it("counts the sign and the name in typed characters, whatever the script", () => {
    const c = made("a"); c.look.sign = "नमस्ते दोस्तों!".slice(0, 16); c.name = "रिया";
    expect(read(withCharacters([c])).ok).toBe(true);
  });
  it("survives the format upgrade, an architecture restore and Clear canvas", () => {
    const up = upgradeToFormat2(withCharacters([made("a")], 1)) as { ok: true; document: AnyCanvasDocument };
    expect(up.document).toMatchObject({ format: 2, characters: [{ id: "a" }] });
    const back = restoreArchitecture(up.document, { format: 2, elements: [], frames: [], lessons: [] });
    expect(back.ok && back.document.characters).toHaveLength(1);
    const s = open(up.document); s.clearCanvas(); s.clear();
    expect(s.characters).toHaveLength(1);
  });
  it("is one undo step per change, and the character screen never undoes a board change", () => {
    const s = open();
    expect(s.canUndoCharacters).toBe(false);
    expect(s.setCharacters([made("a")])).toBe(true);
    expect(s.setCharacters([made("a")])).toBe(false); // nothing changed
    expect(s.setCharacters([{ ...made("a"), bg: "nope" }])).toBe(false); // refused, never half applied
    expect(s.canUndoCharacters).toBe(true);
    s.undo(); expect(s.characters).toHaveLength(0); expect(s.canRedoCharacters).toBe(true);
    s.redo(); expect(s.characters).toHaveLength(1);
    s.edit([{ id: "r1", type: "rect", x: 0, y: 0, w: 10, h: 10, seed: 1 } as never]);
    s.checkpoint(); s.edit([{ id: "r1", type: "rect", x: 5, y: 0, w: 10, h: 10, seed: 1 } as never]);
    expect(s.canUndoCharacters).toBe(false);
    expect(s.characters).toHaveLength(1);
  });
  it("mixes three different ideas the document accepts", () => {
    for (let n = 0; n < 200; n++) {
      const three = mixCharacters();
      expect(new Set(three.map((c) => c.name)).size).toBe(3);
      expect(read(withCharacters(three.map(({ say: _, ...c }, i) => ({ id: `m${i}`, ...c })))).ok).toBe(true);
    }
    expect(Object.values(CHARACTER_PARTS).every((p) => Object.keys(p).length > 1)).toBe(true);
  });
});

describe("an AI's answer about a character", () => {
  const good = { name: " Dr <b>Mo ", hair: "updo", clothes: "coat", print: "plain", pose: "sign", hat: "none", ears: "none", extra: "round", eyes: "full", skin: "#A9683F", hairColor: "#9a9aa3", top: "#ffffff", trim: "#2f7f86", headset: "#ffd166", accent: "#ffc53d", bg: "#cfe3e0", sign: "Ask me anything today", say: "A bun.", missing: ["bag", "a sword", "bag"] };
  it("becomes something the document accepts, with only listed words for what is missing", () => {
    const r = characterReply(good);
    expect(r).toMatchObject({ name: "Dr b Mo", bg: "#cfe3e0", missing: ["bag"], look: { hair: "updo", skin: "#a9683f" } });
    const { say: _, missing: __, ...c } = r as NonNullable<typeof r>;
    expect(read(withCharacters([{ id: "a", ...c }])).ok).toBe(true);
  });
  it("keeps her current part or colour where the answer is wrong, and refuses one that is mostly wrong", () => {
    const was = made("a", 2), r = characterReply({ ...good, hair: "toString", top: "red", bg: "url(x)" }, was);
    expect(r).toMatchObject({ name: "Tess", bg: was.bg, look: { hair: "curls", top: was.look.top, clothes: "coat" } });
    for (const bad of [null, [], "x", {}, { hair: "bob" }]) expect(characterReply(bad, was)).toBeUndefined();
  });
});
