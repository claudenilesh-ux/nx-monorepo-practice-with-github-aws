// Page model shared by every layer: a page (Shot) is pictures (Icon) built from SVG path parts, plus the lines
// the tutor says, each able to draw more pictures. Plain data, no DOM: runs on web, React Native and Node.
import type { Font, Style } from "./elements";
import type { Anim } from "./anim";
import type { Move } from "./compose";
export const W = 900, H = 680; // size of one page in world units

export type Part = { d: string; fill?: string; color?: string; text?: string; size?: number; left?: boolean; flow?: boolean; mono?: boolean; bold?: boolean; serif?: boolean; heavy?: boolean; face?: Font; deco?: boolean; anim?: Anim; move?: Move; pen?: Partial<Style>; raw?: boolean }; // move: a picture part that acts (compose.ts) // text: written along d; mono: typewriter font (bold: its heavy cut); heavy: bold sans in any look; flow: data dots travel along it
export type Icon = { parts: Part[]; x: number; y: number; s: number; depth: number; of?: string; pic?: boolean; tie?: string }; // tie: pictures with the same tie are one thing when edited (a designed card: its shadow, outline, words)
// // of: the item that drew it; pic: a card's own picture (the canvas document keeps both, nothing draws them)
export type Line = { who: string; text: string; draw?: Icon[] };
export type Shot = { chapter: number; title: string; angle: string; tilt: number; close: number; icons: Icon[]; lines: Line[]; board?: boolean; look?: "sketch" | "build"; h?: number; w?: number; paper?: string; glow?: string; wash?: string; keys?: string[] }; // keys: words the captions colour (Code Reel); h, w: page size when not H, W; paper: page colour; glow: stage-light backdrop in this colour

export const at = (parts: Part[], x: number, y: number, s = 1, depth = 1): Icon => ({ parts, x, y, s, depth });
