"use client";
// Drawing toolbar and shape properties panel (shown only when the tutor is not drawing). Presentational: the
// Whiteboard owns the state and passes it in.
import { FILLS, FONTS, STROKES, fontWeight, type El, type Font, type Kind, type Style } from "@nx-learning/canvas-core";
import { useState } from "react";

export type Tool = "hand" | "select" | Exclude<Kind, "path" | "anim"> | "eraser";
export type Look = Style & { font: Font; size: number; bold?: boolean | number }; // what new shapes get; the panel edits it

// icons drawn on a 24x24 grid
export const TOOLS: { id: Tool; key?: string; title: string; d: string }[] = [
  { id: "hand", key: "h", title: "Hand (pan)", d: "M8 13V5.5a1.5 1.5 0 0 1 3 0V11 M11 11V4a1.5 1.5 0 0 1 3 0v7 M14 11V5.5a1.5 1.5 0 0 1 3 0V14a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-2.8L3.2 13a1.5 1.5 0 0 1 2.6-1.5L8 14" },
  { id: "select", key: "1", title: "Select", d: "M6 3l12 9-5.5 1.2L9.5 19z" },
  { id: "rect", key: "2", title: "Rectangle", d: "M6 5h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" },
  { id: "diamond", key: "3", title: "Diamond", d: "M12 3l9 9-9 9-9-9z" },
  { id: "ellipse", key: "4", title: "Ellipse", d: "M12 3.5a8.5 8.5 0 1 0 0.01 0z" },
  { id: "arrow", key: "5", title: "Arrow", d: "M4 12h15 M14 7l5 5-5 5" },
  { id: "line", key: "6", title: "Line", d: "M4 12h16" },
  { id: "draw", key: "7", title: "Pen", d: "M4 20l4-1L19 8l-3-3L5 16z M14 7l3 3" },
  { id: "text", key: "8", title: "Text", d: "M5 6V5h14v1 M12 5v14 M9 19h6" },
  { id: "table", key: "9", title: "Table", d: "M4 5h16v14H4z M4 10h16 M4 15h16 M10 5v14 M15 5v14" },
  { id: "note", key: "n", title: "Sticky note", d: "M5 4h10l4 4v12H5z M15 4v4h4 M8 12h8 M8 16h5" },
  { id: "eraser", key: "0", title: "Eraser", d: "M4 15l8.5-8.5 6 6L12 19H8z M10 19h10" },
];
// Design mode (architecture diagrams): only what a V1 diagram can hold, so no free shapes
const by = (id: Tool) => TOOLS.find((t) => t.id === id)!;
export const DESIGN_TOOLS = [by("hand"), by("select"), { id: "node" as Tool, key: "c", title: "Component", d: "M5 7h14v10H5z M12 3.5V7 M12 17v3.5" }, by("arrow"), by("eraser")];
// V2.03C-U5 unified canvas: every drawing tool plus the component tool, on one canvas (Whiteboard design.unified)
export const UNIFIED_TOOLS = [by("hand"), by("select"), DESIGN_TOOLS[2], ...TOOLS.filter((t) => t.id !== "hand" && t.id !== "select")];
// C1 Q4 creator Studio: look around and pick objects to restyle; creating, moving, resizing, deleting and layering stay
// behind the internal authoring flag (the engine keeps every capability)
export const CREATOR_TOOLS = [by("hand"), by("select")];
export const SHAPES = new Set<Tool>(["rect", "diamond", "ellipse", "arrow", "line", "draw", "text", "table", "note"]);
const WORDS = new Set(["text", "note", "rect", "diamond", "ellipse", "table"]);

const Icon = ({ d, w = 1.8 }: { d: string; w?: number }) => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>;

export function Toolbar({ tool, locked, onTool, onLock, tools = TOOLS }: { tool: Tool; locked: boolean; onTool: (t: Tool) => void; onLock?: () => void; tools?: typeof TOOLS }) {
  return (
    <div className="tutor-tools" role="toolbar" aria-label={onLock ? "Drawing tools" : "View tools"}>
      {onLock && <><button title={`Keep tool after drawing: ${locked ? "on" : "off"} (Q)`} aria-label="Keep tool after drawing" aria-pressed={locked} onClick={onLock}>
        <Icon d={locked ? "M7 11V8a5 5 0 0 1 10 0v3 M5 11h14v10H5z M12 15v2" : "M7 11V8a5 5 0 0 1 9.6-2 M5 11h14v10H5z M12 15v2"} />
      </button>
      <span className="tutor-sep" /></>}
      {tools.map((t) => (
        <button key={t.id} title={`${t.title}${t.key ? ` (${t.key.toUpperCase()})` : ""}`} aria-label={t.title} aria-pressed={tool === t.id} onClick={() => onTool(t.id)}>
          <Icon d={t.d} />{t.key && t.key !== "h" && <small>{t.key.toUpperCase()}</small>}
        </button>
      ))}
    </div>
  );
}

type PanelProps = { kinds: Set<string>; current: Look; selected: number; fonts: Record<Font, string>; onStyle: (p: Partial<Look>) => void; onLayer?: (how: "back" | "down" | "up" | "front") => void }; // onLayer: none, no Layers section

// what applies to the selection, or to the tool about to draw
export function Properties({ kinds, current, selected, fonts, onStyle, onLayer }: PanelProps) {
  const has = (...k: string[]) => k.some((x) => kinds.has(x));
  return (
    <div className="tutor-props" aria-label="Shape properties">
      <Section title="Stroke"><Swatches colors={STROKES} value={current.stroke} onPick={(stroke) => onStyle({ stroke })} /></Section>
      {has("rect", "diamond", "ellipse", "note", "table") && <Section title="Background"><Swatches colors={FILLS} value={current.fill} onPick={(fill) => onStyle({ fill })} /></Section>}
      {[...kinds].some((k) => WORDS.has(k)) && <>
        <Section title="Font family"><FontPicker value={current.font ?? "hand"} fonts={fonts} onPick={(font) => onStyle({ font })} /></Section>
        <Section title="Font size"><div className="tutor-row">
          <Choice value={current.size} onPick={(size) => onStyle({ size })} options={[[16, "Small", "S"], [22, "Medium", "M"], [28, "Large", "L"], [36, "Extra large", "XL"], [56, "Huge", "2XL"]]} />
          <button className="tutor-choice" title="Smaller" aria-label="Smaller" onClick={() => onStyle({ size: Math.max(8, Math.round(current.size * 0.8)) })}>A−</button>
          <button className="tutor-choice" title="Bigger" aria-label="Bigger" onClick={() => onStyle({ size: Math.min(200, Math.round(current.size * 1.25)) })}>A+</button>
        </div></Section>
        <Section title="Weight"><Choice value={!!current.bold} onPick={(bold) => onStyle({ bold })} options={[[false, "Regular", "Aa"], [true, "Bold", <b key="b">Aa</b>]]} /></Section>
      </>}
      {!has("text") && <Section title="Stroke width"><Choice value={current.width} onPick={(width) => onStyle({ width })} options={[[1, "Thin", <Icon key="1" d="M4 12h16" w={1} />], [2, "Bold", <Icon key="2" d="M4 12h16" w={2.5} />], [4, "Extra bold", <Icon key="4" d="M4 12h16" w={4} />]]} /></Section>}
      {has("rect", "diamond", "ellipse", "arrow", "line", "table") && <>
        <Section title="Stroke style"><Choice value={current.dash} onPick={(dash) => onStyle({ dash })} options={[["solid", "Solid", <Icon key="s" d="M4 12h16" />], ["dashed", "Dashed", <Icon key="d" d="M4 12h4 M10 12h4 M16 12h4" />], ["dotted", "Dotted", <Icon key="o" d="M4 12h.5 M8 12h.5 M12 12h.5 M16 12h.5 M20 12h.5" />]]} /></Section>
        <Section title="Sloppiness"><Choice value={current.rough} onPick={(rough) => onStyle({ rough })} options={[[0, "Architect", <Icon key="0" d="M4 15c4-5 6 2 9-2s5-2 7-3" />], [1, "Artist", <Icon key="1" d="M4 15c3-6 6 3 9-2s4-3 7-3 M5 16c3-5 6 2 9-2" />], [2, "Cartoonist", <Icon key="2" d="M4 14c3-6 6 3 9-2s4-3 7-3 M4 17c3-6 6 3 9-2s4-3 7-3 M6 15c2-4 5 1 8-1" />]]} /></Section>
      </>}
      {has("rect", "diamond") && <Section title="Edges"><Choice value={current.round} onPick={(round) => onStyle({ round })} options={[[false, "Sharp", <Icon key="s" d="M6 18V6h12" />], [true, "Round", <Icon key="r" d="M6 18v-8a4 4 0 0 1 4-4h8" />]]} /></Section>}
      <Section title="Opacity">
        <input type="range" min={0} max={100} value={current.opacity} onChange={(e) => onStyle({ opacity: Number(e.target.value) })} aria-label="Opacity" />
      </Section>
      {selected > 0 && onLayer && <Section title="Layers"><div className="tutor-row">
        <button title="Send to back" aria-label="Send to back" onClick={() => onLayer("back")}><Icon d="M12 4v10 M8 10l4 4 4-4 M6 19h12" /></button>
        <button title="Send backward" aria-label="Send backward" onClick={() => onLayer("down")}><Icon d="M12 5v14 M7 14l5 5 5-5" /></button>
        <button title="Bring forward" aria-label="Bring forward" onClick={() => onLayer("up")}><Icon d="M12 19V5 M7 10l5-5 5 5" /></button>
        <button title="Bring to front" aria-label="Bring to front" onClick={() => onLayer("front")}><Icon d="M12 20V10 M8 14l4-4 4 4 M6 5h12" /></button>
      </div></Section>}
    </div>
  );
}

// three quick choices, then every font in a list, each name written in its own font
function FontPicker({ value, fonts, onPick }: { value: Font; fonts: Record<Font, string>; onPick: (f: Font) => void }) {
  const [open, setOpen] = useState(false), face = (f: Font) => ({ fontFamily: fonts[f], fontWeight: fontWeight(f) });
  const quick = FONTS.slice(0, 3), extra = !quick.some(([f]) => f === value);
  return <>
    <div className="tutor-row">
      {quick.map(([f, name]) => <button key={f} className="tutor-choice" aria-label={name} title={name} aria-pressed={value === f} onClick={() => onPick(f)}><span style={face(f)}>Aa</span></button>)}
      <button className="tutor-choice" aria-label="More fonts" title="More fonts" aria-expanded={open} aria-pressed={extra} onClick={() => setOpen((o) => !o)}><span style={extra ? face(value) : undefined}>{extra ? "Aa" : "…"}</span></button>
    </div>
    {open && <ul className="tutor-fonts" role="listbox" aria-label="Fonts">
      {FONTS.map(([f, name]) => <li key={f}><button role="option" aria-selected={value === f} onClick={() => { onPick(f); setOpen(false); }} style={face(f)}>{name}</button></li>)}
    </ul>}
  </>;
}

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => <div className="tutor-section"><h4>{title}</h4>{children}</div>;

function Swatches({ colors, value, onPick }: { colors: string[]; value: string; onPick: (c: string) => void }) {
  return (
    <div className="tutor-row">
      {colors.map((c) => <button key={c} className="tutor-swatch" title={c === "transparent" ? "Transparent" : c} aria-label={c === "transparent" ? "Transparent" : c} aria-pressed={value === c} onClick={() => onPick(c)}
        style={{ background: c === "transparent" ? "repeating-conic-gradient(var(--border-default) 0 25%, var(--bg-surface) 0 50%) 0 0 / 10px 10px" : c }} />)}
      <label className="tutor-swatch" title="Custom colour" aria-pressed={!colors.includes(value)} style={{ background: value === "transparent" ? "var(--bg-surface)" : value }}>
        <input type="color" aria-label="Custom colour" value={value.startsWith("#") && value.length === 7 ? value : "#000000"} onChange={(e) => onPick(e.target.value)} />
      </label>
    </div>
  );
}

function Choice<T extends string | number | boolean>({ value, options, onPick }: { value: T; options: [T, string, React.ReactNode][]; onPick: (v: T) => void }) {
  return <div className="tutor-row">{options.map(([v, label, face]) => <button key={String(v)} className="tutor-choice" aria-label={label} title={label} aria-pressed={value === v} onClick={() => onPick(v)}>{face}</button>)}</div>;
}

// the text being typed, laid over the shape it belongs to; toScreen maps world points to the board's pixels
export function TextBox({ el, cell, z, at, fonts, value, onChange, onDone }: { el: El; cell?: [number, number]; z: number; at: (x: number, y: number) => [number, number]; fonts: Record<Font, string>; value: string; onChange: (v: string) => void; onDone: () => void }) {
  const rows = el.cells?.length ?? 1, cols = el.cells?.[0].length ?? 1;
  const base = cell ? 20 : el.size ?? 22, lines = Math.max(1, value.split("\n").length + Math.floor(value.length / Math.max(1, (el.w - 24) / (base * 0.55))));
  const inShape = !cell && el.type !== "text", tall = Math.min(el.h - 8, lines * base * 1.2); // words in a shape sit in its middle, like on the canvas
  const box = cell ? { x: el.x + (el.w * cell[1]) / cols, y: el.y + (el.h * cell[0]) / rows, w: el.w / cols, h: el.h / rows }
    : el.type === "text" ? { x: el.x, y: el.y, w: Math.max(200, el.w + 40), h: Math.max(el.h, 40) } : { x: el.x + 12, y: el.y + el.h / 2 - tall / 2, w: el.w - 24, h: tall };
  const [left, top] = at(box.x, box.y), size = base * z;
  return <textarea autoFocus value={value} onChange={(e) => onChange(e.target.value)} onBlur={onDone} aria-label="Edit text" className={`tutor-textbox${inShape ? " in-shape" : ""}`}
    onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Escape" || (e.key === "Enter" && (e.metaKey || e.ctrlKey || cell))) { e.preventDefault(); onDone(); } }}
    style={{ left, top, width: box.w * z, height: box.h * z, font: `${fontWeight(el.font)} ${size}px ${fonts[el.font ?? "hand"]}`, color: el.stroke, textAlign: el.type === "text" && !el.center ? "left" : "center" }} />;
}
