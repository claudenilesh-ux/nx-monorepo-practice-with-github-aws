// "Export it as MP4 for reels 16:9 in 720p" → what to make. The chat handles these itself, without the AI.
// After one export, a tweak ("add subtitles", "make it 4K 60fps", "remove the watermark") makes it again with that change.
export type ExportKind = "mp4" | "png" | "jpg" | "pdf";
export type ExportAsk = {
  kind: ExportKind; width: number; height: number; fps: number; quality: "standard" | "high" | "max"; captions: boolean; watermark: boolean; voice?: string;
  ratio: [number, number]; res: number; // shape and short side the size came from, so "make it 4K" keeps the shape
  fit?: boolean; // V2.03C-U2 "Fit to video": lay the lesson out again for the frame (only offered for an unedited lesson; the control is U5)
};
// a file made for the chat: url to download it (only while the page is open), details to show beside it
export type ExportFile = { url: string; name: string; size: number; kind: ExportKind; details: string[] };

export const VOICES = ["hannah", "diana", "autumn", "austin", "daniel", "troy"];
const MIN = 240, MAX = 4096;
const even = (n: number) => Math.round(Math.min(MAX, Math.max(MIN, n)) / 2) * 2; // encoders need even sizes
const DEFAULT: ExportAsk = { kind: "mp4", width: 1920, height: 1080, fps: 30, quality: "high", captions: true, watermark: true, ratio: [16, 9], res: 1080 };
const FORMAT = /\b(mp4|video|reels?|shorts?|tiktok|pdf|png|jpe?g|image|picture|photo|screenshot)\b/;

// what a message says about each option; options it does not mention are left out
function mentioned(t: string): Partial<ExportAsk> {
  const out: Partial<ExportAsk> = {}, format = t.match(FORMAT)?.[1];
  if (format) out.kind = format === "pdf" ? "pdf" : /^jpe?g$/.test(format) ? "jpg" : /^(png|image|picture|photo|screenshot)$/.test(format) ? "png" : "mp4";
  const size = t.match(/\b(\d{3,4})\s*[x×]\s*(\d{3,4})\b/), ratio = t.match(/\b(\d{1,2})\s*[:x×/]\s*(\d{1,2})\b/);
  if (size) { out.width = even(Number(size[1])); out.height = even(Number(size[2])); }
  else if (ratio && Number(ratio[1]) && Number(ratio[2])) out.ratio = [Number(ratio[1]), Number(ratio[2])]; // an explicit ratio beats a named shape
  else if (/\b(portrait|vertical|reels?|shorts?|tiktok|stor(y|ies))\b/.test(t)) out.ratio = [9, 16];
  else if (/\bsquare\b/.test(t)) out.ratio = [1, 1];
  else if (/\b(landscape|horizontal|widescreen|youtube)\b/.test(t)) out.ratio = [16, 9];
  const res = /\b(4k|uhd|2160p?)\b/.test(t) ? 2160 : /\b(2k|qhd|1440p?)\b/.test(t) ? 1440 : /\b(1080p?|full ?hd)\b/.test(t) ? 1080 : /\b720p?\b/.test(t) ? 720 : 0;
  if (res) out.res = res;
  const fps = t.match(/\b(24|25|30|60)\s*(fps|frames)\b/)?.[1];
  if (fps) out.fps = Number(fps) >= 60 ? 60 : 30;
  if (/\b(best|max|highest|top) quality\b|\bbest\b/.test(t)) out.quality = "max";
  else if (/\b(small|smaller|light|standard)\b/.test(t)) out.quality = "standard";
  else if (/\bhigh quality\b/.test(t)) out.quality = "high";
  const off = (w: string) => new RegExp(`\\b(no|without|remove|hide|drop|turn off|take off|get rid of)\\s+(the\\s+|any\\s+|all\\s+)?${w}`).test(t);
  const on = (w: string) => new RegExp(`\\b(add|with|show|include|turn on|put|need|want|keep)\\s+(the\\s+|some\\s+|a\\s+)?${w}`).test(t);
  const CAP = "(captions?|subtitles?|subs)", MARK = "(watermark|logo)", VOICE = "(voice|voice-?over|narration|audio|sound)";
  if (off(CAP)) out.captions = false; else if (on(CAP)) out.captions = true;
  if (off(MARK)) out.watermark = false; else if (on(MARK)) out.watermark = true;
  if (off(VOICE)) out.voice = undefined;
  else if (on(VOICE) || /\b(voice-?over|narrat\w+)\b/.test(t)) out.voice = VOICES.find((v) => t.includes(v)) ?? VOICES[0];
  return out;
}

// size from shape and short side, unless an exact size was given
const sized = (a: ExportAsk, exact: boolean): ExportAsk => {
  if (exact) return a;
  const [x, y] = a.ratio;
  return { ...a, ...(x >= y ? { width: even((a.res * x) / y), height: a.res } : { width: a.res, height: even((a.res * y) / x) }) };
};
const isQuestion = (t: string) => /^\s*(how|what|why|when|who|which|explain|teach|tell me)\b/.test(t); // a question about exporting is a lesson

// smooth: a motion-graphics lesson (Creative), made at 60 fps unless the message names a frame rate
export function parseExport(text: string, smooth = false): ExportAsk | undefined {
  const t = ` ${text.toLowerCase()} `;
  if (isQuestion(t) || !FORMAT.test(t) || !/\b(export|save|download|render|convert)\b|\b(as|to|into|in)\s+(an?\s+)?(mp4|pdf|png|jpe?g|video)\b/.test(t)) return;
  const m = mentioned(t);
  return sized({ ...DEFAULT, ...(smooth && { fps: 60 }), ...m }, m.width !== undefined);
}

// a change to the last export ("add subtitles", "make it 4K", "again without the watermark"); undefined: not about it
export function refineExport(text: string, last: ExportAsk): ExportAsk | undefined {
  const t = ` ${text.toLowerCase()} `, m = mentioned(t);
  if (isQuestion(t) && !/^\s*(can|could) you\b/.test(t)) return;
  if (!/\b(mp4|video|pdf|png|jpe?g)\b/.test(t)) delete m.kind; // "show it with a picture" is a lesson change, not a PNG
  const tweak = /\b(add|remove|make|change|use|switch|set|with|without|no|turn|again|redo|regenerate|re-?export|re-?render|instead|higher|lower|bigger|smaller|also|keep|put|drop|hide|show|want|need)\b/.test(t);
  if (!tweak || (!Object.keys(m).length && !/\b(again|redo|regenerate|re-?export|re-?render)\b/.test(t))) return;
  return sized({ ...last, ...m }, m.width !== undefined || (!m.ratio && !m.res)); // a new shape or resolution: sized again
}
