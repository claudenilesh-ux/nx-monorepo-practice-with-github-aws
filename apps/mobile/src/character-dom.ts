// The little of a browser that the character engine (apps/next-app/public/characters/archloom-character.js) touches, so
// the phone runs that same file: its drawing, looks, feelings and movement are never copied. The engine writes into this
// tree as it would into SVG; character-view.tsx draws the tree with Skia. babel.config.js hands these names to the file.
// Not a DOM: only what the engine calls. A new call there fails scripts/character-engine.test.mjs first.
type Listener = (event: { type: string; detail?: unknown; preventDefault: () => void }) => void;

export class Node {
  attrs: Record<string, string> = {};
  children: Node[] = [];
  /** counts what changed on this element itself, and `inner` what changed anywhere under it: the painter keeps the rest */
  rev = 0; inner = 0;
  parent: Node | undefined;
  private touch() { this.rev++; for (let p = this.parent; p; p = p.parent) p.inner++; }
  text = "";
  private on: Set<string> | undefined;
  private heard: Record<string, Listener[]> = {};
  tag: string;
  constructor(tag: string) { this.tag = tag; }

  get id() { return this.attrs.id ?? ""; }
  get dataset() { return { swing: this.attrs["data-swing"], v: this.attrs["data-v"], not: this.attrs["data-not"] }; }
  get textContent() { return this.text; }
  set textContent(t: string) { this.text = t; this.touch(); }
  set innerHTML(markup: string) { this.children = parse(markup); for (const c of this.children) c.parent = this; this.inner++; this.touch(); }
  getAttribute(k: string): string | null { return this.attrs[k] ?? null; }
  hasAttribute(k: string) { return k in this.attrs; }
  setAttribute(k: string, value: unknown) { const s = String(value); if (this.attrs[k] !== s) { this.attrs[k] = s; this.touch(); } }
  removeAttribute(k: string) { delete this.attrs[k]; this.touch(); }
  /** the only class the engine turns on and off is "on": the parts she wears */
  classList = { toggle: (name: string, on: boolean) => { this.on ??= new Set(); if (this.on.has(name) === on) return; if (on) this.on.add(name); else this.on.delete(name); this.touch(); } };
  hasClass(name: string) { return !!this.on?.has(name) || (this.attrs.class ?? "").split(" ").includes(name); }
  /** CSS variables set on this element */
  vars: Record<string, string> = {};
  style = {
    setProperty: (k: string, value: string) => { if (this.vars[k] !== value) { this.vars[k] = value; this.touch(); } },
    removeProperty: (k: string) => { delete this.vars[k]; this.touch(); },
  };
  addEventListener(type: string, f: Listener) { (this.heard[type] ??= []).push(f); }
  removeEventListener(type: string, f: Listener) { this.heard[type] = (this.heard[type] ?? []).filter((x) => x !== f); }
  dispatchEvent(event: Event_) { for (const f of this.heard[event.type] ?? []) f(event); return !event.stopped; }
  /** "[name]" or ".name", as the engine asks */
  querySelectorAll(q: string): Node[] {
    const name = /^\[([\w-]+)\]$/.exec(q)?.[1], cls = /^\.([\w-]+)$/.exec(q)?.[1];
    if (!name && !cls) throw new Error(`character-dom: selector ${q}`);
    const out: Node[] = [], walk = (n: Node) => { for (const c of n.children) { if (name ? c.hasAttribute(name) : c.hasClass(cls!)) out.push(c); walk(c); } };
    walk(this);
    return out;
  }
}

/** The engine's own markup (always well formed) as a tree. */
export function parse(markup: string): Node[] {
  const root = new Node("root"), open = [root];
  for (const m of markup.matchAll(/<(\/?)([a-zA-Z]+)((?:\s+[\w:-]+(?:="[^"]*"|='[^']*')?)*)\s*(\/?)>|([^<]+)/g)) {
    const at = open[open.length - 1];
    if (m[5] !== undefined) { at.text += m[5]; continue; }
    if (m[1]) { open.pop(); continue; }
    const n = new Node(m[2]);
    for (const a of m[3].matchAll(/([\w:-]+)(?:="([^"]*)"|='([^']*)')?/g)) n.attrs[a[1]] = a[2] ?? a[3] ?? "";
    n.parent = at; at.children.push(n);
    if (!m[4]) open.push(n);
  }
  for (const c of root.children) c.parent = undefined;
  return root.children;
}

class Event_ {
  stopped = false; type: string; detail: unknown;
  constructor(type: string, init?: { detail?: unknown }) { this.type = type; this.detail = init?.detail; }
  preventDefault = () => { this.stopped = true; };
}
class HTMLElement_ extends Node {
  static observedAttributes: string[] = [];
  shadowRoot!: Node;
  constructor() { super("archloom-character"); }
  attachShadow() { this.shadowRoot = new Node("shadow"); }
  attributeChangedCallback?(name: string, old: string | null, now: string | null): void;
  override setAttribute(k: string, value: unknown) {
    const old = this.getAttribute(k); super.setAttribute(k, value);
    if ((this.constructor as typeof HTMLElement_).observedAttributes.includes(k)) this.attributeChangedCallback?.(k, old, String(value));
  }
  /** she is asked to look at places in her own drawing: 0..1 across and down */
  getBoundingClientRect() { return { left: 0, top: 0, width: 807, height: 605 }; }
}

/** Sound as numbers: what the engine's analyse() reads. */
class AudioBuffer_ {
  private data: Float32Array; sampleRate: number;
  constructor(data: Float32Array, rate: number) { this.data = data; this.sampleRate = rate; }
  get duration() { return this.data.length / this.sampleRate; }
  getChannelData() { return this.data; }
}
// analyse() asks this only to bring a sound to its own rate
class OfflineAudioContext_ {
  destination = null;
  private src: { buffer?: AudioBuffer_ } = {};
  private length: number; private rate: number;
  constructor(_channels: number, length: number, rate: number) { this.length = length; this.rate = rate; }
  createBufferSource() { return (this.src = Object.assign(this.src, { connect() { /* one source, one output */ }, start() { /* rendered below */ } })); }
  async startRendering() {
    const from = this.src.buffer!, a = from.getChannelData(), k = from.sampleRate / this.rate, out = new Float32Array(this.length);
    for (let i = 0; i < out.length; i++) { // each new sample is the mean of the old ones it covers: no false high tones
      const s = Math.floor(i * k), e = Math.max(s + 1, Math.floor((i + 1) * k)); let sum = 0;
      for (let j = s; j < e; j++) sum += a[j] ?? 0;
      out[i] = sum / (e - s);
    }
    return new AudioBuffer_(out, this.rate);
  }
}

/** One character of the engine, as the phone uses it (its README is the comment at the top of the engine file). */
export type Actor = HTMLElement_ & {
  look: object; emotion: string; state: string; calm: { matches: boolean };
  tick(dt: number): void; connectedCallback(): void; stop(): void; poke(part: string): void; lookAt(x: number, y: number): void;
  // a sound being spoken: how the engine's play() keeps it, filled here from the phone's own player
  track: Track | null; moods: unknown[]; mood: number; t0: number; ctx: { currentTime: number }; voice: { stop(): void } | null;
};
export type Track = { fps: number; level: number[]; open: number[]; wide: number[]; hiss: number[] };
export type Engine = { new (): Actor; analyse(sound: AudioBuffer_, how?: { moods?: boolean }): Promise<Track>; parts: Record<string, string[]> };

let made: Engine | undefined;
/** The names the engine file reads from the browser. */
export const browser = {
  HTMLElement: HTMLElement_, CustomEvent: Event_, AudioBuffer: AudioBuffer_, OfflineAudioContext: OfflineAudioContext_,
  customElements: { get: () => made, define: (_: string, c: unknown) => { made = c as Engine; } },
  CSS: { supports: (_: string, value: string) => /^#[0-9a-f]{6}$/i.test(value) },
  matchMedia: () => ({ matches: false }),
};
export const engine = () => { if (!made) throw new Error("the character engine is not loaded"); return made; };

/**
 * Lip sync while a sound plays. The phone hands over the sound in short pieces as it plays (it cannot read a whole MP3
 * first, as the web does), so each piece goes through the engine's own analyse() and is added to the growing track.
 * expo-audio does not say where a piece belongs or how many samples make a second: the pieces are counted, and the
 * player's own time says how fast they come.
 */
const RATES = [8000, 11025, 16000, 22050, 24000, 32000, 44100, 48000, 96000];
export function listener(rate = 44100) {
  const track: Track = { fps: 50, level: [], open: [], wide: [], hiss: [] };
  let loud = 0.05, tail = new Float32Array(0), end = 0, first: { t: number; n: number } | undefined, start: number | undefined, count = 0, queue = Promise.resolve();
  const now = () => performance.now() / 1000;
  let heard = 0, wall = now(); // the player was `heard` seconds in at `wall`
  return {
    track,
    /** the engine's clock: what is heard now, moving on smoothly between pieces and never past what has come */
    clock: { get currentTime() { return Math.min(heard && heard + now() - wall, end - 0.05); } },
    /** frames: one channel of sound; t: the player's time now, in seconds */
    hear(frames: ArrayLike<number>, t: number) {
      heard = t; wall = now(); start ??= wall;
      if (t > 0) first ??= { t, n: count }; // some pieces come before the player starts
      const nearest = (r: number) => RATES.reduce((a, b) => (Math.abs(b - r) < Math.abs(a - r) ? b : a));
      if (first && t - first.t > 0.6) rate = nearest((count - first.n) / (t - first.t));
      else if (wall - start > 0.15) rate = nearest(count / (wall - start)); // a first guess: they come about as fast as they are heard
      count += frames.length;
      // the end of the piece before goes first: analyse() looks at 30 ms at a time, and a cut in the middle of it reads as another vowel
      const before = tail, size = before.length + frames.length, from = Math.max(0, (count - size) / rate);
      end = count / rate;
      let e = 0; for (let i = 0; i < frames.length; i++) e += frames[i] ** 2;
      const rms = Math.sqrt(e / Math.max(1, frames.length));
      loud = Math.max(0.02, rms, loud * 0.995); // the loudest lately: quiet speech still opens the mouth, a pause closes it
      // analyse() measures loudness against the sound it is given: a buzz as loud as the loudest lately goes after the piece
      const gap = Math.round(rate * 0.04), buzz = Math.round(rate * 0.08), sound = new Float32Array(size + gap + buzz);
      sound.set(before); sound.set(frames as Float32Array, before.length); tail = sound.slice(Math.max(0, size - Math.round(rate * 0.06)), size);
      const half = Math.max(1, Math.round((rate / 11025) * 4)); // slow enough to outlive the change of rate
      for (let i = 0; i < buzz; i++) sound[size + gap + i] = Math.floor(i / half) % 2 ? -loud : loud;
      const n = Math.max(1, Math.round((size / rate) * track.fps)), at = Math.round(from * track.fps), skip = before.length ? 1 : 0, hz = rate;
      queue = queue.then(async () => {
        const got = await engine().analyse(new AudioBuffer_(sound, hz), { moods: false });
        for (const k of ["level", "open", "wide", "hiss"] as const) for (let i = skip; i < n; i++) track[k][at + i] = got[k][i] ?? 0;
      }).catch(() => undefined);
      return queue;
    },
  };
}
