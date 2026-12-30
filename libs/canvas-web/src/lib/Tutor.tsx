"use client";
// Drop-in tutor for any React web app: one canvas plus a chat. Mount it full-size in any container.
//   <Tutor endpoint="/api/tutor/lesson" fetch={authedFetch} />   (inside a [data-ui="v2"] element; fonts default to the V2 tokens)
// The host owns the shell (projects, sharing, theme, settings) and passes `fetch` that signs requests to tutor-service.
import { useEffect, useMemo, useRef } from "react";
import { CanvasSession, type Font, type Store } from "@nx-learning/canvas-core";
import { useSession } from "@nx-learning/canvas-react";
import { tokens } from "@nx-learning/design-tokens";
import Chat from "./Chat";
import { webExporter } from "./exporter";
import { pauseSpeech, speak, webStore } from "./platform";
import Whiteboard from "./Whiteboard";

// document: keep the canvas as one canonical document (CanvasSession, V2.03C-U2); off by default: today's Session
export type TutorOptions = { endpoint?: string; referenceUrl?: string; speechUrl?: string; storeKey?: string; store?: Store; fetch?: typeof fetch; voice?: boolean; fonts?: Partial<Record<Font, string>>; exports?: boolean; document?: boolean };
type Props = TutorOptions & { transcribeUrl?: string; className?: string };
// V2 fonts from the tokens (the host loads their files), the rest built into macOS, Windows, iOS and Android, with fallbacks
export const SYSTEM_FONTS = {
  hand: tokens.font.handwritten,
  sans: tokens.font.application,
  code: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
  codebold: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace", // drawn at weight 700
  serif: tokens.font.serif,
  italic: tokens.font.serif, // drawn italic; a host without Instrument Serif gets Georgia
  rounded: "ui-rounded, 'SF Pro Rounded', 'Arial Rounded MT Bold', 'Varela Round', system-ui, sans-serif",
  marker: "'Marker Felt', 'Comic Sans MS', 'Chalkboard SE', cursive",
  display: "Impact, 'Arial Black', 'Helvetica Neue', sans-serif",
};

/**
 * One tutor session and its fonts, for a host that places the board and the chat itself (Archloom's V2 shell puts the
 * board in its stage and the chat in its panel). Made once per mount: give the host component a new key to switch board.
 * exports: false leaves the exporter out, so export requests are answered "not available yet".
 * store: where the board and memory are kept (default: this browser); a host may keep the board on its server.
 */
export function useTutor({ endpoint = "/api/lesson", referenceUrl, speechUrl = "/api/speech", storeKey = "tutor", store = webStore, fetch: send = fetch, voice = false, fonts: given = {}, exports = true, document: canvas = false }: TutorOptions = {}) {
  const fonts: Record<Font, string> = useMemo(() => ({ ...SYSTEM_FONTS, ...given }), [JSON.stringify(given)]);
  const voiceRef = useRef(false);
  const session = useSession(() => ({ endpoint, answer: endpoint.replace(/[^/]*$/, "answer"), reference: referenceUrl, storeKey, store, fetch: send, speak: (t) => (voiceRef.current ? speak(t) : undefined), pauseSpeech, exporter: exports ? webExporter(fonts, speechUrl, send) : undefined }), canvas ? CanvasSession : undefined);
  useEffect(() => { voiceRef.current = voice; if (!voice && typeof speechSynthesis !== "undefined") speechSynthesis.cancel(); }, [voice]);
  return { session, fonts };
}

/** The tutor stylesheet; mount it once wherever tutor parts are shown. */
export const TutorStyles = () => <style>{CSS}</style>;

/** Wraps a board or a chat placed by the host: the tutor's scoped styles and font variables, filling its container. */
export function TutorFrame({ fonts, className = "", children }: { fonts: Record<Font, string>; className?: string; children: React.ReactNode }) {
  return <div className={`tutor tutor-part ${className}`} style={{ "--font-sans": fonts.sans, "--font-hand": fonts.hand } as React.CSSProperties}>{children}</div>;
}

export default function Tutor({ transcribeUrl = "/api/transcribe", className = "", ...options }: Props) {
  const { session, fonts } = useTutor(options);
  return (
    <div className={`tutor ${className}`} style={{ "--font-sans": fonts.sans, "--font-hand": fonts.hand } as React.CSSProperties}>
      <TutorStyles />
      <Whiteboard session={session} fonts={fonts} />
      <Chat session={session} transcribeUrl={transcribeUrl} fetch={options.fetch} exports={options.exports} />
    </div>
  );
}

// one small stylesheet scoped by the tutor- prefix. Colours, radii and sizes are the host's V2 CSS variables ([data-ui="v2"],
// libs/design-tokens/src/v2.scss), so light and dark both work; only the panel shadow is local (no V2 shadow role).
// wide screens: icon rail, canvas, chat side by side; narrow ones stack them (rail on top, chat below)
const CSS = `
.tutor { --shadow: 0 1px 2px rgba(23,36,84,.06), 0 4px 16px rgba(23,36,84,.06);
  position: absolute; inset: 0; display: flex; gap: var(--shell-gap); padding: var(--shell-gap); box-sizing: border-box; background: var(--bg-base);
  font: 400 14px/21px var(--font-sans), system-ui, sans-serif; color: var(--text-primary); }
.tutor *, .tutor *::before, .tutor *::after { box-sizing: border-box; }
.tutor button { font: inherit; color: inherit; cursor: pointer; min-height: var(--control-height); padding: 0 12px; border: 1px solid var(--border-default); border-radius: var(--radius-md); background: var(--bg-surface); }
.tutor button:hover:not(:disabled) { background: var(--bg-hover); }
.tutor button:disabled { opacity: .45; cursor: default; }
.tutor button:focus-visible, .tutor textarea:focus-visible, .tutor input:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 1px; }
.tutor-sep { width: 1px; align-self: stretch; margin: 4px 3px; background: var(--border-default); }
.tutor-hand { font-family: var(--font-hand), cursive; }

.tutor-board { position: relative; flex: 1; min-width: 0; border: 1px solid var(--border-default); border-radius: var(--radius-panel); overflow: hidden; background: var(--canvas-bg); }
.tutor-board canvas { display: block; width: 100%; height: 100%; touch-action: none; }
.tutor-tools, .tutor-zoom, .tutor-props, .tutor-drawing, .tutor-dock > button { position: absolute; background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-lg); box-shadow: var(--shadow); }
.tutor-dock { position: absolute; top: 12px; left: 12px; right: 12px; display: flex; gap: 6px; align-items: flex-start; pointer-events: none; }
.tutor-dock > * { pointer-events: auto; }
.tutor .tutor-dock > button { position: static; flex: none; width: 46px; min-height: 46px; padding: 0; display: grid; place-items: center; }
.tutor .tutor-dock > button[aria-expanded="true"] { background: var(--bg-hover); border-color: var(--control-border); }
.tutor-dock .tutor-tools, .tutor-dock .tutor-drawing { position: static; transform: none; }
.tutor-tools { display: flex; gap: 3px; min-width: 0; overflow-x: auto; padding: 5px; }
.tutor-tools button { position: relative; flex: none; width: var(--control-height); padding: 0; border: 0; display: grid; place-items: center; }
.tutor-tools button[aria-pressed="true"] { background: var(--action-primary, var(--accent-primary)); color: var(--text-on-action, var(--text-on-accent)); }
.tutor-tools small { position: absolute; right: 3px; bottom: 1px; font-size: 9px; line-height: 1; color: var(--text-muted); }
.tutor-tools button[aria-pressed="true"] small { color: var(--text-on-action, var(--text-on-accent)); }
.tutor-drawing { display: flex; align-items: center; gap: 6px; padding: 4px 4px 4px 14px; color: var(--text-muted); white-space: nowrap; min-width: 0; }
.tutor-drawing span { padding: 7px 0; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.tutor-lessons { display: grid; gap: 2px; margin-bottom: 8px; }
.tutor-lessons label { display: flex; gap: 8px; align-items: center; padding: 5px 0; cursor: pointer; accent-color: var(--indicator, var(--accent-primary)); }
.tutor-lesson-go { display: flex; gap: 6px; flex-wrap: wrap; }
.tutor-shape { display: flex; gap: 4px; }
.tutor-shape button { flex: 1; padding: 6px 4px; display: grid; gap: 1px; }
.tutor-shape button.on { background: var(--action-primary, var(--accent-primary)); border-color: var(--action-primary, var(--accent-primary)); color: var(--text-on-action, var(--text-on-accent)); }
.tutor-shape small { font-size: 11px; opacity: 0.75; font-variant-numeric: tabular-nums; }
.tutor-note { display: block; margin-top: 6px; font-size: 12px; line-height: 16px; color: var(--text-muted); }
.tutor-zoom { left: 12px; bottom: 12px; display: flex; gap: 2px; padding: 4px; }
.tutor-zoom button { border: 0; min-width: var(--control-height); padding: 0 8px; font-variant-numeric: tabular-nums; }
.tutor-props { top: 64px; left: 12px; width: 212px; max-height: calc(100% - 140px); overflow-y: auto; padding: 4px 12px 12px; }
.tutor-section h4 { margin: 10px 0 6px; font-size: 12px; line-height: 18px; font-weight: 600; color: var(--text-muted); }
.tutor-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.tutor-row button { min-height: 32px; width: 38px; padding: 0; display: grid; place-items: center; border-color: transparent; background: var(--bg-base); }
.tutor-row .tutor-choice[aria-pressed="true"], .tutor-props .tutor-row button[aria-pressed="true"]:not(.tutor-swatch) { background: var(--bg-hover); border-color: var(--control-border); }
.tutor .tutor-swatch { position: relative; width: 24px; min-height: 24px; height: 24px; padding: 0; border: 1px solid var(--control-border); border-radius: 6px; cursor: pointer; }
.tutor .tutor-swatch[aria-pressed="true"] { outline: 2px solid var(--learning); outline-offset: 1px; }
.tutor-swatch input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
.tutor-props input[type=range] { width: 100%; accent-color: var(--indicator, var(--accent-primary)); }
.tutor-textbox { position: absolute; padding: 0; line-height: 1.2; background: transparent; border: 1px dashed var(--learning); outline: none; resize: none; overflow: hidden; }
.tutor-textbox.in-shape { border: 0; caret-color: var(--indicator, var(--accent-primary)); }
.tutor-fonts { list-style: none; margin: 6px 0 0; padding: 4px; border: 1px solid var(--border-default); border-radius: var(--radius-md); background: var(--bg-surface); }
.tutor-fonts button { width: 100%; min-height: 32px; border: 0; text-align: left; font-size: 16px; background: transparent; }
.tutor-fonts button[aria-selected="true"], .tutor-fonts button:hover { background: var(--bg-hover); }

.tutor-chat { width: var(--panel-width); flex: none; display: flex; flex-direction: column; background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-panel); overflow: hidden; }
.tutor-spacer { flex: 1; }

.tutor-rail { flex: none; width: 56px; display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 10px 0; background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-panel); }
.tutor-rail button { width: 40px; min-height: 40px; padding: 0; border-color: transparent; display: grid; place-items: center; }
.tutor-rail button.on { background: var(--bg-hover); border-color: var(--control-border); }
.tutor-logo { display: grid; place-items: center; width: 34px; height: 34px; margin-bottom: 6px; border-radius: 10px; background: var(--action-primary, var(--accent-primary)); color: var(--text-on-action, var(--text-on-accent)); font-weight: 700; }
.tutor-drawer { position: absolute; z-index: 20; top: var(--shell-gap); bottom: var(--shell-gap); left: calc(var(--shell-gap) * 2 + 56px); width: 320px; max-width: calc(100% - 2 * var(--shell-gap)); overflow-y: auto;
  padding: 0 16px 16px; background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-panel); box-shadow: 0 8px 32px rgba(23,36,84,.16); }
.tutor-drawer header { position: sticky; top: 0; display: flex; align-items: center; justify-content: space-between; padding: 12px 0; background: var(--bg-surface); border-bottom: 1px solid var(--border-default); }
.tutor-drawer header b { font-size: 16px; }
.tutor-drawer header button { width: var(--control-height); padding: 0; border-color: transparent; }
.tutor-drawer section { padding: 12px 0; border-bottom: 1px solid var(--border-default); }
.tutor-drawer section:last-child { border-bottom: 0; }
.tutor-drawer h4 { margin: 0 0 8px; font-size: 12px; line-height: 18px; font-weight: 600; color: var(--text-muted); text-transform: uppercase; letter-spacing: .04em; }
.tutor-ok { margin-left: 6px; color: var(--state-success); text-transform: none; letter-spacing: 0; }
.tutor-switch { display: grid; grid-template-columns: auto 1fr; column-gap: 8px; align-items: center; padding: 6px 0; cursor: pointer; accent-color: var(--indicator, var(--accent-primary)); }
.tutor-switch small { grid-column: 2; font-size: 12px; line-height: 16px; color: var(--text-muted); }
.tutor-key { display: grid; gap: 8px; font-size: 12px; line-height: 17px; color: var(--text-muted); }
.tutor-key div { display: flex; gap: 8px; }
.tutor-key input, .tutor-key select { width: 100%; min-height: 34px; padding: 0 10px; border: 1px solid var(--control-border); border-radius: var(--radius-md); background: var(--bg-surface); font: inherit; font-size: 13px; color: var(--text-primary); }
.tutor-learned { font-size: 12px; line-height: 18px; color: var(--text-muted); }
.tutor-learned ul { margin: 0 0 8px; padding-left: 18px; }
.tutor-learned button { min-height: 28px; font-size: 12px; }
.tutor-messages { flex: 1; overflow-y: auto; padding: 16px; display: flex; flex-direction: column; gap: 10px; }
.tutor-welcome { margin-top: auto; text-align: center; }
.tutor-welcome + .tutor-hint { margin: 8px auto auto; max-width: 52ch; }
.tutor .tutor-welcome h2 { margin: 0 0 24px; line-height: 1.15; font-size: 24px; font-weight: 600; letter-spacing: -.02em; text-wrap: balance; }
.tutor-ideas { display: grid; grid-template-columns: repeat(auto-fit, minmax(max(220px, 40%), 1fr)); gap: 8px; }
.tutor .tutor-ideas button { justify-content: flex-start; min-height: 52px; height: auto; padding: 10px 16px; border: 1px solid var(--glass-rim, var(--border-default)); border-radius: 18px; background: var(--glass-fill-small, var(--bg-surface)); color: var(--text-primary); font-size: 14px; font-weight: 500; line-height: 20px; text-align: left; transition: transform var(--dur-quick, 160ms) var(--ease-standard, ease), background var(--dur-quick, 160ms) var(--ease-standard, ease); }
.tutor .tutor-ideas button:hover:not(:disabled) { background: var(--bg-hover); transform: translateY(calc(-1 * var(--move-xs, 0px) / 2)); }
.tutor-hint { margin: auto 0; text-align: center; color: var(--text-muted); }
.tutor-msg { max-width: 92%; padding: 9px 12px; border-radius: var(--radius-lg); background: var(--bg-base); border: 1px solid var(--border-default); }
.tutor-msg p { margin: 0; white-space: pre-wrap; }
.tutor-msg.from-tutor p + p { margin-top: 8px; }
.tutor-msg .tutor-h { margin: 12px 0 4px; font-size: 14px; font-weight: 700; }
.tutor-msg b { display: block; margin-bottom: 2px; font-weight: 700; }
.tutor-msg img { display: block; max-width: 100%; max-height: 180px; border-radius: var(--radius-md); margin-bottom: 6px; }
.tutor-msg.from-user { align-self: flex-end; background: var(--bg-hover); border-color: transparent; }
.tutor-msg.from-note { align-self: center; max-width: 100%; padding: 0 6px; background: none; border: 0; font-size: 12px; line-height: 18px; color: var(--text-muted); text-align: center; }
.tutor-msg.error { color: var(--state-error); }
.tutor-msg-acts { align-self: flex-end; display: flex; gap: 2px; margin-top: -4px; opacity: 0.55; transition: opacity 120ms; }
.tutor-msg-acts:hover, .tutor-msg-acts:focus-within { opacity: 1; }
@media (hover: hover) and (pointer: fine) { .tutor-msg-acts:not(:hover, :focus-within) { opacity: 0; } .tutor-msg:hover + .tutor-msg-acts { opacity: 1; } } /* shown for the question pointed at; always on touch */
.tutor .tutor-msg-acts button { width: 30px; min-height: 30px; padding: 0; border: 0; background: none; color: var(--text-muted); display: grid; place-items: center; }
.tutor .tutor-msg-acts button:hover:not(:disabled) { background: var(--bg-hover); color: var(--text-primary); }
.tutor-msg-acts svg { width: 16px; height: 16px; }
.tutor-typing { color: var(--text-muted); }
.tutor-dots { display: inline-flex; gap: 3px; margin-left: 6px; vertical-align: middle; }
.tutor-dots span { width: 5px; height: 5px; border-radius: 50%; background: currentColor; animation: tutor-bounce 1.1s infinite ease-in-out; }
.tutor-dots span:nth-child(2) { animation-delay: .15s; } .tutor-dots span:nth-child(3) { animation-delay: .3s; }
.tp { display: flex; flex-direction: column; gap: 10px; line-height: 1.55; }
.tp h3 { margin: 2px 0 0; font-size: 17px; line-height: 1.3; } .tp h4 { margin: 10px 0 -2px; font-size: 15px; }
.tp p { margin: 0; white-space: normal; } .tp ul, .tp ol { margin: 0; padding-left: 20px; } .tp li + li { margin-top: 3px; }
.tp strong { display: inline; margin: 0; } .tp code { font: 12.5px ui-monospace, Menlo, monospace; background: var(--bg-hover); padding: 1px 5px; border-radius: 5px; }
.tp-muted { color: var(--text-muted); font-size: 13px; } .tp-muted.small { font-size: 12px; }
.tp-card { display: flex; flex-direction: column; gap: 8px; padding: 12px; border: 1px solid var(--border-default); border-radius: 14px; background: var(--bg-surface); }
.tp-title { display: flex; justify-content: space-between; align-items: center; font-weight: 700; }
.tp-pill { font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 99px; background: var(--bg-hover); color: var(--text-muted); }
.tp-table { overflow-x: auto; } .tp-table table { width: 100%; border-collapse: collapse; font-size: 13px; }
.tp-table th { text-align: left; font-weight: 700; padding: 6px 8px; border-bottom: 1px solid var(--control-border); } .tp-table td { padding: 6px 8px; border-bottom: 1px solid var(--border-default); vertical-align: top; }
.tp-node { flex: 1 1 0; min-width: 72px; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 1px; padding: 9px 6px; border: 1.5px solid var(--control-border); border-radius: 12px; background: var(--bg-base); transition: transform .2s, box-shadow .2s, border-color .2s; }
.tp-node strong { font-size: 13px; line-height: 1.25; } .tp-node small { font-size: 11px; line-height: 1.3; color: var(--text-muted); } .tp-icon { font-size: 20px; line-height: 1.2; }
.tp-node.lit { border-color: var(--learning); box-shadow: 0 0 0 4px color-mix(in srgb, var(--learning) 22%, transparent); transform: scale(1.05); }
.tp-node.tone-green { border-color: #2f9e64; } .tp-node.tone-amber { border-color: #d97b29; } .tp-node.tone-red { border-color: #d64545; } .tp-node.tone-blue { border-color: #2463eb; } .tp-node.tone-violet { border-color: #7c4ddb; }
.tp-flow-row, .tp-sim-row { display: flex; gap: 8px; justify-content: center; }
.tp-arrow { display: flex; flex-direction: column; align-items: center; color: var(--text-muted); font-size: 15px; line-height: 1.1; padding: 3px 0; } .tp-arrow em { font-size: 11px; font-style: normal; font-weight: 600; color: #d97b29; }
.tp-bar { display: grid; grid-template-columns: 1fr auto; gap: 4px 8px; font-size: 13px; } .tp-bar i { grid-column: 1 / -1; height: 14px; border-radius: 7px; }
i.tone-blue { background: #2463eb; } i.tone-green { background: #2f9e64; } i.tone-amber { background: #d97b29; } i.tone-red { background: #d64545; } i.tone-violet { background: #7c4ddb; }
.tp .tone-green { color: #1f8a53; } .tp .tone-red { color: #c43c3c; } .tp .tone-amber { color: #b8621a; }
.tp-stats { display: flex; gap: 14px; flex-wrap: wrap; font-size: 12px; color: var(--text-muted); } .tp-stats b { font-size: 14px; color: var(--text-primary); }
.tp-stats.big { border-top: 1px solid var(--border-default); padding-top: 8px; } .tp-stats.big span { display: flex; flex-direction: column; flex: 1; } .tp-stats.big b { font-size: 22px; } .tp-stats.big b.tone-green { color: #1f8a53; }
.tp-cards { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; } .tp-cards .tp-node { align-items: flex-start; text-align: left; background: var(--bg-surface); border-width: 1px; border-color: var(--border-default); }
.tp-result { text-align: center; font-weight: 600; min-height: 1.5em; }
.tutor .tp-go { min-height: 38px; border-radius: 99px; background: var(--text-primary); color: var(--bg-surface); border: 0; font-weight: 600; }
.tutor .tp-reset { min-height: 30px; font-size: 12px; align-self: flex-end; }
.tutor .tp-quiz button { text-align: left; min-height: 38px; } .tutor .tp-quiz button.right { border-color: #2f9e64; background: color-mix(in srgb, #2f9e64 14%, var(--bg-surface)); } .tutor .tp-quiz button.wrong { border-color: #d64545; background: color-mix(in srgb, #d64545 14%, var(--bg-surface)); }
.tp-demo { gap: 14px; min-width: 0; --td-blue: var(--learning); --td-green: var(--state-success); --td-amber: var(--state-warning, #b8621a); --td-red: var(--state-error); --td-violet: color-mix(in srgb, #7c4ddb 72%, var(--text-primary)); --td-back: var(--glass-solid, var(--bg-surface)); }
.tp-demo .tone-blue { --td: var(--td-blue); } .tp-demo .tone-green { --td: var(--td-green); } .tp-demo .tone-amber { --td: var(--td-amber); } .tp-demo .tone-red { --td: var(--td-red); } .tp-demo .tone-violet { --td: var(--td-violet); }
.tp .tp-demo :is(.td-box, .td-verdict, .td-log li) { color: var(--text-primary); }
.td-stage { position: relative; display: grid; gap: 34px 14px; } .td-stage svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; z-index: 1; }
.td-line { fill: none; stroke: var(--control-border); stroke-width: 1.5; } .td-head { fill: var(--control-border); } .td-stage text { font-size: 12px; font-weight: 600; fill: var(--text-muted); stroke: var(--td-back); stroke-width: 6px; paint-order: stroke; }
.tp .td-group { display: grid; place-content: end center; margin: -26px -8px -12px; padding: 8px 12px; border: 1.5px solid var(--td, var(--control-border)); border-radius: 16px; color: var(--text-muted); font-size: 12px; font-weight: 700; }
.td-box { position: relative; z-index: 2; align-self: center; min-width: 0; min-height: 62px; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 8px 6px; text-align: center; overflow-wrap: anywhere; border: 1.5px solid var(--td, var(--control-border)); border-radius: 12px; background: var(--td-back); transition: box-shadow .2s; }
.td-box strong { font-size: 13px; line-height: 1.25; } .td-box small { font-size: 12px; line-height: 1.3; color: var(--text-muted); } .td-box em { font-size: 12px; font-style: normal; font-weight: 700; color: var(--td, var(--text-primary)); }
.td-box.q { border-style: dashed; border-radius: 26px; } .td-box.lit { box-shadow: 0 0 0 4px color-mix(in srgb, var(--learning) 45%, transparent); }
.td-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.td-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 8px; margin: 0; } .td-stats div { display: flex; flex-direction: column-reverse; justify-content: flex-end; padding: 10px 12px; border-radius: 12px; background: var(--bg-hover); } .td-stats dt { font-size: 12px; color: var(--text-muted); } .td-stats dd { margin: 0; font-size: 20px; font-weight: 700; font-variant-numeric: tabular-nums; }
.td-control { display: flex; flex-direction: column; gap: 4px; min-width: 0; margin: 0; padding: 0; border: 0; } .td-control > div:first-child:not(.td-choices) { display: flex; justify-content: space-between; gap: 12px; } .td-control legend { padding: 0 0 4px; } .td-control output { font-weight: 700; white-space: nowrap; font-variant-numeric: tabular-nums; }
.td-control input[type=range] { width: 100%; height: 32px; margin: 0; accent-color: var(--learning); }
.td-meter { height: 12px; border-radius: 6px; overflow: hidden; background: color-mix(in srgb, var(--state-error) 28%, var(--bg-hover)); } .td-meter i { display: block; height: 100%; background: var(--state-success); transition: width .25s; }
.td-choices { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 4px; padding: 4px; border-radius: 14px; background: var(--bg-hover); } .td-choices label { position: relative; display: grid; cursor: pointer; } .td-choices input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
.td-choices span { display: grid; place-items: center; min-height: 44px; padding: 4px 6px; border-radius: 10px; font-size: 13px; line-height: 1.25; text-align: center; } .td-choices :checked + span { font-weight: 700; background: var(--td-back); box-shadow: 0 0 0 1.5px var(--control-border); } .td-choices :focus-visible + span { outline: 3px solid var(--learning); outline-offset: 1px; }
.td-actions { display: flex; flex-wrap: wrap; gap: 8px; } .tutor .td-actions button { flex: 1 1 130px; min-height: 44px; border-radius: 99px; }
.tp .td-verdict { padding: 10px 14px; border-left: 4px solid var(--td, var(--learning)); border-radius: 12px; background: var(--bg-hover); }
.tp .td-log { max-height: 168px; padding: 8px 14px; overflow-y: auto; list-style: none; border-radius: 12px; background: var(--bg-hover); font-size: 13px; } .tp .td-log li { margin: 0; padding: 4px 0 4px 10px; border-left: 3px solid var(--td, transparent); } .td-log li + li { opacity: .75; }
@media (prefers-reduced-motion: reduce) { .td-box, .td-meter i { transition: none; } }
@media (max-width: 480px) { .td-stage { column-gap: 8px; } }
.tp-steps { gap: 16px; width: 100%; max-width: 576px; padding: 16px; container-type: inline-size; } .tp-steps .tp-title { font-size: 17px; line-height: 1.3; }
.tp .ts-label { margin: 0 0 6px; color: var(--text-muted); font-size: 13px; font-weight: 600; }
.ts-row { position: relative; display: grid; grid-template-columns: repeat(var(--n), minmax(0, 56px)); gap: 6px; } .ts-grid { display: grid; gap: 6px; }
.ts-row b { position: relative; display: grid; place-items: center; min-width: 0; height: 52px; margin: 0; border-radius: 12px; background: var(--bg-hover); font-size: 19px; font-weight: 700; font-variant-numeric: tabular-nums; transition: color .2s; } .ts-row.many b { font-size: clamp(12px, 3.6cqi, 19px); border-radius: 10px; }
.ts-row.win b { color: var(--text-muted); font-weight: 600; } .ts-row.win b.on { background: none; color: var(--text-on-accent); font-weight: 800; }
.ts-window { --step: calc((min(100%, var(--n) * 62px - 6px) + 6px) / var(--n)); position: absolute; top: -4px; left: calc(var(--from) * var(--step)); width: calc(var(--count) * var(--step) - 6px); height: 60px; border-radius: 16px; background: var(--accent-primary); transition: left .32s cubic-bezier(.3,.8,.3,1), width .32s cubic-bezier(.3,.8,.3,1), opacity .2s; } .ts-window.off { width: 0; opacity: 0; transition: none; }
.ts-row b.at, .ts-row.win b.at, .ts-chip.at { background: var(--accent-primary); color: var(--text-on-accent); } .ts-row b.from { box-shadow: inset 0 0 0 2px var(--text-primary); } .ts-row b.empty, .ts-chip.empty { background: none; border: 1.5px dashed var(--control-border); }
.ts-row small { min-height: 18px; margin-top: -2px; font-size: 13px; line-height: 18px; font-weight: 600; text-align: center; white-space: nowrap; }
.ts-chips { display: flex; flex-wrap: wrap; gap: 6px; } .ts-chip { display: inline-flex; align-items: center; gap: 6px; min-height: 40px; padding: 0 12px; border-radius: 12px; background: var(--bg-hover); font-size: 15px; font-weight: 700; font-variant-numeric: tabular-nums; } .ts-chip em { font-style: normal; font-weight: 500; } .ts-chip small { font-size: 13px; font-weight: 600; } .ts-chip.empty { color: var(--text-muted); font-weight: 600; }
.tp .ts-say { min-height: 3.1em; font-size: 16px; }
.ts-nav { display: grid; grid-template-columns: 1fr auto 1fr; gap: 12px; align-items: center; } .ts-nav span { color: var(--text-muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
.tutor .ts-nav button { min-height: 48px; border: 1px solid var(--control-border); border-radius: 99px; background: none; font-size: 15px; font-weight: 600; } .tutor .ts-nav button[aria-disabled=true] { opacity: .38; cursor: default; } .tutor .ts-nav .ts-next { background: var(--text-primary); color: var(--bg-surface); border-color: var(--text-primary); } .tutor .ts-nav .ts-next:hover:not(:disabled) { background: var(--text-primary); opacity: .88; }
.ts-row small.ts-count { min-height: 16px; margin: 0; color: var(--text-muted); font-size: 12px; line-height: 16px; font-weight: 500; }
@media (pointer: coarse) { .tutor .tp-steps .ts-pick button { min-height: 44px; } }
.ts-pick { display: flex; gap: 6px; } .tutor .ts-pick button { min-height: 36px; padding: 0 14px; border: 1px solid var(--control-border); border-radius: 99px; background: none; font-size: 13px; font-weight: 600; white-space: nowrap; } .tutor .ts-pick button[aria-pressed=true] { background: var(--text-primary); color: var(--bg-surface); border-color: var(--text-primary); } .ts-pick.loops { flex-wrap: wrap; }
.ts-draw { display: block; width: 100%; max-width: 440px; height: auto; overflow: visible; } .ts-draw path { fill: none; stroke: var(--control-border); stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; } .ts-draw path.on { stroke: var(--text-primary); stroke-width: 2.6; }
.ts-draw rect, .ts-draw circle { fill: var(--bg-hover); } .ts-draw text { fill: var(--text-primary); font-weight: 700; text-anchor: middle; dominant-baseline: central; } .ts-draw text.small { font-weight: 600; }
.ts-draw .at { fill: var(--accent-primary); } .ts-draw text.at { fill: var(--text-on-accent); } .ts-draw .wait { fill: var(--bg-surface); stroke: var(--text-primary); stroke-width: 2; } .ts-draw text.wait { fill: var(--text-primary); stroke: none; } .ts-draw .done { fill: var(--text-primary); } .ts-draw text.done { fill: var(--bg-surface); }
.ts-try { display: flex; flex-wrap: wrap; gap: 8px; align-items: end; } .ts-try label { flex: 1 1 160px; min-width: 0; color: var(--text-muted); font-size: 13px; font-weight: 600; } .ts-try label.short { flex: 0 1 88px; }
.tutor .ts-try input { display: block; box-sizing: border-box; width: 100%; height: 44px; margin-top: 4px; padding: 0 12px; border: 1px solid var(--control-border); border-radius: 12px; background: none; color: var(--text-primary); font: 500 16px/1.2 inherit; font-family: inherit; }
.tutor .ts-try button { min-height: 44px; padding: 0 18px; border: 1px solid var(--control-border); border-radius: 99px; background: none; font-size: 15px; font-weight: 600; } .tp .ts-try p { flex: 1 0 100%; margin: 0; font-size: 14px; font-weight: 600; } .tp .ts-try p:empty { display: none; }
.tp-steps.every .td-stats { grid-template-columns: repeat(auto-fit, minmax(84px, 1fr)); }
.tutor .ts-play { min-height: 44px; border: 1px solid var(--control-border); border-radius: 99px; background: none; font-size: 15px; font-weight: 600; }
.ts-code { position: relative; max-height: 264px; margin: 0; padding: 8px 0; overflow: auto; border-radius: 12px; background: var(--bg-hover); font: 12.5px/22px ui-monospace, Menlo, monospace; } .ts-code code { display: block; width: max-content; min-width: 100%; padding: 0 12px 0 0; box-sizing: border-box; font: inherit; white-space: pre; } .ts-code i { display: inline-block; width: 34px; margin-right: 10px; color: var(--text-muted); font-style: normal; text-align: right; user-select: none; } .ts-code code.on { background: var(--accent-primary); color: var(--text-on-accent); font-weight: 600; } .ts-code code.on i { color: inherit; }
@media (prefers-reduced-motion: reduce) { .ts-row b, .ts-window { transition: none; } }
.tutor-code summary { display: flex; align-items: center; min-height: 32px; font-size: 13px; font-weight: 600; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; list-style: none; } .tutor-code summary::-webkit-details-marker { display: none; } .tutor-code pre { max-height: 320px; margin: 0 0 6px; overflow: auto; font: 12.5px/1.5 ui-monospace, Menlo, monospace; white-space: pre-wrap; overflow-wrap: anywhere; }
.tp-code { margin: 0; padding: 10px 12px; overflow-x: auto; border-radius: 10px; background: #172454; color: #e8ecf8; font: 12.5px/1.5 ui-monospace, Menlo, monospace; white-space: pre; }
.tp-note { padding: 10px 12px; border-radius: 12px; border-left: 4px solid #2463eb; background: color-mix(in srgb, #2463eb 10%, var(--bg-surface)); } .tp-note strong { display: block; margin-bottom: 2px; }
.tp-note.example { border-color: #7c4ddb; background: color-mix(in srgb, #7c4ddb 10%, var(--bg-surface)); } .tp-note.warn { border-color: #d97b29; background: color-mix(in srgb, #d97b29 10%, var(--bg-surface)); } .tp-note.key { border-color: #2f9e64; background: color-mix(in srgb, #2f9e64 10%, var(--bg-surface)); }
@keyframes tutor-bounce { 0%, 70%, 100% { transform: translateY(0); opacity: .35; } 35% { transform: translateY(-4px); opacity: 1; } }
.tutor-steps { list-style: none; margin: 0; padding: 12px 14px; display: grid; gap: 7px; border-radius: var(--radius-lg); background: var(--bg-base); border: 1px solid var(--border-default); position: relative; overflow: hidden; }
.tutor-steps::after { content: ""; position: absolute; left: 0; bottom: 0; height: 3px; width: 40%; background: linear-gradient(90deg, transparent, var(--indicator, var(--accent-primary)), transparent); animation: tutor-glide 1.8s infinite ease-in-out; }
@keyframes tutor-glide { from { transform: translateX(-100%); } to { transform: translateX(260%); } }
.tutor-steps li { display: flex; align-items: center; color: var(--text-muted); opacity: .45; transition: opacity .4s, color .4s; }
.tutor-steps li.done { opacity: .8; } .tutor-steps li.now { opacity: 1; color: var(--text-primary); font-weight: 600; }
.tutor-steps li i { flex: none; width: 18px; height: 18px; margin-right: 9px; border-radius: 50%; border: 1.5px solid var(--border-default); display: grid; place-items: center; font-style: normal; font-size: 11px; color: #fff; transition: background .3s, border-color .3s; }
.tutor-steps li.now i { border-color: var(--indicator, var(--accent-primary)); border-top-color: transparent; animation: tutor-spin .9s linear infinite; }
.tutor-steps li.done i { background: #15a05a; border-color: #15a05a; }
@keyframes tutor-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .tutor-steps::after, .tutor-dots span, .tutor-steps li.now i { animation: none; } }

.tutor-chat form { padding: 10px 12px 12px; border-top: 1px solid var(--border-default); }
.tutor-status { margin: 0 0 6px; font-size: 12px; line-height: 18px; color: var(--text-muted); }
.tutor-attach-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 6px; }
.tutor-attach-row .tutor-status { margin: 0; display: inline-flex; align-items: center; gap: 6px; }
.tutor-attachment { position: relative; display: inline-flex; gap: 4px; }
.tutor-attachment img { display: block; height: 56px; border-radius: var(--radius-md); border: 1px solid var(--border-default); }
.tutor-attachment button { position: absolute; top: -8px; right: -8px; min-height: 22px; padding: 0 6px; border-radius: 99px; font-size: 12px; }
.tutor-compose, .tutor-field { display: flex; align-items: flex-end; gap: 6px; } .tutor-field { flex: 1; min-width: 0; }
.tutor-compose textarea { flex: 1; min-width: 0; field-sizing: content; max-height: 160px; resize: none; font: inherit; color: inherit; padding: 7px 10px; border: 1px solid var(--control-border); border-radius: var(--radius-md); }
.tutor-compose textarea::placeholder { color: var(--text-muted); }
.tutor-compose button { width: var(--control-height); padding: 0; flex: none; border-color: transparent; }
.tutor-compose button.on { background: color-mix(in srgb, var(--state-error) 12%, var(--bg-surface)); color: var(--state-error); }
.tutor-compose button.primary { background: var(--accent-primary); color: var(--text-on-accent); }
.tutor-compose button.primary:hover:not(:disabled) { background: var(--accent-hover); }
.tutor-compose button.primary:disabled { background: color-mix(in srgb, var(--accent-primary) 45%, var(--bg-surface)); opacity: 1; }

.tutor-muted { color: var(--text-muted); font-size: 12px; line-height: 18px; }
.tutor-ready { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; margin-top: 8px; }
.tutor-design { display: flex; flex-wrap: wrap; gap: 6px; }
.tutor .tutor-play { background: var(--action-primary, var(--accent-primary)); border-color: transparent; color: var(--text-on-action, var(--text-on-accent)); font-weight: 600; }
.tutor .tutor-play:hover:not(:disabled) { background: var(--action-hover, var(--accent-hover)); }
.tutor-doc { display: inline-block; padding: 4px 10px; border-radius: var(--radius-md); background: var(--bg-surface); border: 1px solid var(--border-default); font-style: normal; font-size: 12px; }
.tutor-asks { display: flex; flex-wrap: wrap; gap: 6px; }
.tutor-new-story { align-self: flex-start; margin-top: 8px; }
.tutor-story { width: min(520px, calc(100vw - 32px)); max-height: calc(100vh - 32px); padding: 0; border: 1px solid var(--border-default); border-radius: var(--radius-panel); background: var(--bg-surface); color: var(--text-primary); box-shadow: 0 8px 32px rgba(23,36,84,.16); }
.tutor-story::backdrop { background: rgba(10,15,30,.4); }
.tutor-story form { display: grid; gap: 12px; padding: 20px; border-top: 0; }
.tutor-story h2 { margin: 0; font-size: 18px; line-height: 26px; }
.tutor-story label, .tutor-story fieldset { display: grid; gap: 6px; font-size: 13px; font-weight: 600; }
/* its own class, not .tutor-field: that one is the Ask bar and takes the glass pill under Clear Glass */
.tutor-story-field { display: grid; gap: 6px; min-width: 0; font-size: 13px; font-weight: 600; }
.tutor-story-field uic-select { --select-width: 100%; display: block; font-weight: 400; }
.tutor-story fieldset { margin: 0; padding: 10px 12px; border: 1px solid var(--border-default); border-radius: var(--radius-md); }
.tutor-story legend { padding: 0 4px; }
.tutor-story .tutor-switch { font-weight: 400; }
.tutor-story textarea, .tutor-story select { width: 100%; padding: 8px 10px; border: 1px solid var(--control-border); border-radius: var(--radius-md); background: var(--bg-surface); color: var(--text-primary); font: 400 14px/20px var(--font-sans), system-ui, sans-serif; resize: vertical; }
.tutor-story textarea[readonly] { background: var(--bg-base); color: var(--text-muted); }
.tutor-story-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.tutor-story-row > :first-child { grid-column: 1 / -1; } /* Style (the longest names) on its own row, Aspect and Length side by side */
.tutor-story-pic { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.tutor-story-pic img { width: 64px; height: 64px; object-fit: cover; border-radius: var(--radius-md); border: 1px solid var(--border-default); }
.tutor-story footer { display: flex; justify-content: flex-end; gap: 8px; }
.tutor-asks button { min-height: 28px; padding: 0 10px; border-radius: 99px; font-size: 12px; }
.tutor-file { display: flex; flex-direction: column; gap: 8px; margin-top: 8px; padding: 10px; background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-lg); }
.tutor-file video, .tutor-file img { display: block; width: 100%; max-height: 220px; margin: 0; object-fit: contain; background: var(--bg-base); border-radius: var(--radius-md); }
.tutor-file-pdf { display: grid; place-items: center; height: 96px; border-radius: var(--radius-md); background: var(--bg-base); font-weight: 700; font-size: 20px; color: var(--state-error); }
.tutor-file-name { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tutor-file-details { display: flex; flex-wrap: wrap; gap: 4px; margin: 0; padding: 0; list-style: none; }
.tutor-file-details li { padding: 1px 8px; border-radius: 99px; background: var(--bg-hover); font-size: 12px; line-height: 20px; color: var(--text-muted); }
.tutor-download { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: var(--control-height); border-radius: var(--radius-md); background: var(--action-primary, var(--accent-primary)); color: var(--text-on-action, var(--text-on-accent)); font-weight: 600; text-decoration: none; }
.tutor-download:hover { background: var(--action-hover, var(--accent-hover)); }
.tutor-download:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 1px; }
.tutor.tutor-part { position: relative; inset: auto; width: 100%; height: 100%; padding: 0; gap: 0; background: none; }
.tutor-part > .tutor-board { flex: 1; }
.tutor-part > .tutor-chat { flex: 1; width: auto; border: 0; border-radius: 0; }
.tutor-disabled { margin: 0; padding: 12px 16px; border-top: 1px solid var(--border-default); }
@media (max-width: 760px) {
  .tutor { flex-direction: column; }
  .tutor-chat { width: auto; height: 46%; }
  .tutor-rail { width: auto; min-height: 56px; flex-direction: row; padding: 0 8px; }
  .tutor-logo { margin: 0 6px 0 0; }
  .tutor-drawer { left: var(--shell-gap); right: var(--shell-gap); width: auto; top: calc(var(--shell-gap) * 2 + 56px); }
  .tutor-props { width: 180px; }
}

/* V3.01 LI-6 Clear Glass chat and Quick check (UI-23 r26 chat 20c/20f/20g, quiz 20d, desktop 21b/23e). Only under the
   Clear Glass look; classic keeps the rules above. Lime is a fill with ink text only (send, Create visual story). */
[data-look="clear-glass"] .tutor-chat { position: relative; background: transparent; border: 0; }
[data-look="clear-glass"] .tutor-state { align-self: flex-start; margin: 12px 16px 0; padding: 3px 10px; border: 1px solid var(--glass-rim); border-radius: 99px; background: var(--glass-fill-small); box-shadow: var(--glass-highlight); color: var(--text-primary); font-size: 12px; line-height: 18px; }
[data-look="clear-glass"] .tutor-state[data-state="failed"] { color: var(--state-error); }
[data-look="clear-glass"] .tutor-msg { border: 0; background: none; padding: 0; }
[data-look="clear-glass"] .tutor-msg.from-tutor { max-width: var(--reading-measure, 36em); font-size: var(--reading-size, 16px); line-height: var(--reading-line-height, 1.6); }
[data-look="clear-glass"] .tutor-msg.from-user { padding: 9px 16px; border-radius: 22px; background: var(--action-primary); color: var(--text-on-action); }
[data-look="clear-glass"] .tutor-msg.from-user .tutor-msg-acts { color: inherit; }
[data-look="clear-glass"] .tutor-wait { display: inline-flex; align-items: center; gap: 8px; margin: 0; color: var(--text-muted); }
[data-look="clear-glass"] .tutor-wait-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--text-primary); animation: tutor-pulse var(--dur-ambient, 6s) var(--ease-standard, ease) infinite; animation-duration: 1.6s; }
[data-look="clear-glass"] .tutor-wait[data-state="failed"] .tutor-wait-dot { background: var(--state-error); animation: none; }
@keyframes tutor-pulse { 0%, 100% { opacity: .35; transform: scale(.8); } 50% { opacity: 1; transform: scale(1); } }
[data-look="clear-glass"] .tutor-answer-acts { flex-direction: row; flex-wrap: wrap; gap: 8px; }
[data-look="clear-glass"] .tutor .tutor-answer-acts button { min-height: 40px; padding: 0 16px; border-radius: 99px; font-weight: 600; transition: transform var(--dur-quick, 160ms) var(--ease-standard, ease); }
[data-look="clear-glass"] .tutor .tutor-answer-acts button:active:not(:disabled) { transform: scale(.97); }
[data-look="clear-glass"] .tutor .tutor-create { border: 0; background: var(--accent-primary); color: var(--text-on-accent); }
[data-look="clear-glass"] .tutor .tutor-quick { border: 1px solid var(--glass-rim); background: var(--glass-fill-small); box-shadow: var(--glass-highlight); color: var(--text-primary); }
[data-look="clear-glass"] .tutor-chat form { border-top: 0; }
[data-look="clear-glass"] .tutor-compose { align-items: flex-end; gap: 8px; }
[data-look="clear-glass"] .tutor-field { gap: 2px; padding: 1px 3px; border: 1px solid var(--glass-rim); border-radius: 26px; background: var(--glass-fill-small); box-shadow: var(--glass-highlight); }
[data-look="clear-glass"] .tutor-compose textarea { min-height: 44px; padding: 12px 6px; border: 0; border-radius: 0; background: none; font-size: 16px; line-height: 20px; }
[data-look="clear-glass"] .tutor-compose button { width: 44px; height: 44px; border-radius: 50%; }
[data-look="clear-glass"] .tutor-compose button.primary { width: 48px; height: 48px; }
[data-look="clear-glass"] .tp-card { border: 1px solid var(--glass-rim); background: var(--glass-fill-small); box-shadow: var(--glass-highlight); }
[data-look="clear-glass"] .tp-quiz .tp-title { color: var(--text-faint); font-size: 11px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; }
[data-look="clear-glass"] .tp-quiz-options { display: grid; gap: 8px; }
[data-look="clear-glass"] .tutor .tp-quiz button { display: flex; align-items: center; gap: 12px; min-height: 48px; padding: 0 14px; border: 1px solid var(--glass-rim); border-radius: 18px; background: var(--glass-fill-small); color: var(--text-primary); font-size: 15px; text-align: left; transition: border-color var(--dur-quick, 160ms) var(--ease-standard, ease), background var(--dur-quick, 160ms) var(--ease-standard, ease); }
[data-look="clear-glass"] .tutor .tp-quiz button:disabled { opacity: 1; }
[data-look="clear-glass"] .tp-letter { display: grid; place-items: center; flex: none; width: 26px; height: 26px; border: 1px solid var(--control-border); border-radius: 50%; font-size: 12px; font-weight: 600; }
[data-look="clear-glass"] .tutor .tp-quiz button.right { border: 2px solid var(--state-success); background: var(--glass-fill-small); }
[data-look="clear-glass"] .tutor .tp-quiz button.right .tp-letter { border: 0; background: var(--state-success); color: #fff; }
[data-look="clear-glass"] .tutor .tp-quiz button.wrong { border: 2px solid var(--state-error); background: var(--glass-fill-small); }
[data-look="clear-glass"] .tp-quiz-why { margin: 0; padding: 12px 14px; border-radius: 18px; background: var(--glass-fill-strong, var(--bg-surface)); color: var(--text-muted); animation: tutor-reveal var(--dur-gentle, 360ms) var(--ease-enter, ease-out) both; }
[data-look="clear-glass"] .tp-quiz-why b { display: inline; color: var(--text-primary); }
@keyframes tutor-reveal { from { opacity: 0; transform: translateY(var(--move-sm, 8px)); } to { opacity: 1; transform: none; } }
[data-look="clear-glass"] .tp-quiz.big { padding: 0; border: 0; background: none; box-shadow: none; }
[data-look="clear-glass"] .tp-quiz.big .tp-quiz-q { margin: 4px 0 10px; color: var(--text-display, var(--text-primary)); font-size: clamp(26px, 3.2vw, 34px); font-weight: var(--display-weight, 300); letter-spacing: var(--display-tracking, -0.035em); line-height: 1.08; }
[data-look="clear-glass"] .tp-quiz.big .tp-quiz-q b { display: inline; color: var(--text-primary); font-weight: 700; }
.tutor-check { position: absolute; inset: 0; z-index: 5; display: grid; align-content: start; gap: 14px; padding: 16px; overflow-y: auto; background: var(--glass-solid, var(--bg-surface)); }
[data-look="clear-glass"] .tutor-check { background: color-mix(in srgb, var(--bg-base) 92%, transparent); -webkit-backdrop-filter: var(--glass-blur); backdrop-filter: var(--glass-blur); animation: tutor-reveal var(--dur-scene, 520ms) var(--ease-emphasized, ease) both; }
.tutor-check header { display: flex; align-items: center; gap: 14px; }
.tutor .tutor-check-back { display: grid; place-items: center; width: 44px; height: 44px; padding: 0; border-radius: 50%; }
.tutor-check-dots { display: flex; gap: 6px; margin: 0; padding: 0; list-style: none; }
.tutor-check-dots li { width: 18px; height: 3px; border-radius: 2px; background: var(--border-default); } .tutor-check-dots li.on { background: var(--text-primary); }
.tutor .tutor-check-next { justify-self: start; min-height: 44px; padding: 0 20px; border: 0; border-radius: 99px; background: var(--action-primary); color: var(--text-on-action); font-weight: 600; }
@media (prefers-reduced-motion: reduce) { [data-look="clear-glass"] :is(.tutor-wait-dot, .tp-quiz-why, .tutor-check) { animation: none; } [data-look="clear-glass"] .tutor .tutor-answer-acts button { transition: none; } }
`;
