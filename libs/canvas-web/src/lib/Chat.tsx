"use client";
// The private AI chat (C1): type, speak (recorded, then turned into text on the server) or attach material. Questions are
// answered here only; nothing is drawn on the shared canvas. A story is made only by Create visual story, a dialog that
// shows exactly what is sent. A picture can start a story there, or (ticked) be read as a design reference; a video is
// always a design reference, sent as a few still frames.
import { Fragment, useEffect, useRef, useState, type ElementType, type ReactNode } from "react";
import { STORY_LABEL, STYLES, answerSource, blocks, codeMessage, quizzesOf, type PageShape, type Session, type StoryLength, type StoryRequest } from "@nx-learning/canvas-core";
import { Steps } from "./Waiting";
import Parts, { QuickCheck } from "./Parts";
import { useAiState } from "./Living";
import { readDoc, recordVoice, shrinkImage, stopSpeaking, transcribe, videoFrames } from "./platform";

const Icon = ({ d }: { d: string }) => <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>;
const PLUS = "M12 5v14 M5 12h14";
const MIC = "M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3z M19 11a7 7 0 0 1-14 0 M12 18v3 M8 21h8";
const SEND = "M12 19V6 M6 12l6-6 6 6";
const STOP = "M7 7h10v10H7z";
const COPY = "M9 9h11v11H9z M5 15H4V4h11v1", EDIT = "M4 20l4-1L19 8l-3-3L5 16z M14 7l3 3", RETRY = "M4 12a8 8 0 1 0 2.4-5.7 M4 4v4h4";

// exports: offer the export commands in the hint. disabled: why the learner cannot ask (no composer; history stays)
// newStory: the workspace header owns New story (C1); pending opens the dialog once, done() acknowledges it
type Props = { session: Session; transcribeUrl: string; fetch?: typeof fetch; exports?: boolean; disabled?: string; newStory?: { pending: boolean; done: () => void };
  // Home's Ask bar with a file or a voice clip (the question text alone goes straight to session.ask): handled here once,
  // by the same attach and voice paths as this composer's own buttons
  incoming?: Incoming;
  // a story was created or is played here: the host brings the canvas into view
  onBoard?: () => void };
export type Incoming = { text: string; file?: File; clip?: Blob };

// the phone app's first questions (apps/mobile chat.tsx)
const IDEAS = ["Explain 9 AI Engineering Concepts", "How does a CDN work?", "Explain photosynthesis for kids", "How does a letter travel by post?"];
const LONG = 500; // characters: a longer message is lesson material

// AC.04 R8: the learner's code is folded under its size; the words stay in view
const Said = ({ text }: { text: string }) => {
  const c = codeMessage(text);
  return c ? <><details className="tutor-code"><summary>Your code, {c.lines} line{c.lines > 1 ? "s" : ""}</summary><pre tabIndex={0}>{c.code}</pre></details>{c.words && <p>{c.words}</p>}</> : <p>{text}</p>;
};

export default function Chat({ session, transcribeUrl, fetch: post = fetch, exports = true, disabled, newStory, incoming, onBoard }: Props) {
  const [text, setText] = useState("");
  // pics: one picture, or frames of a video; design: read it as a design to copy, not a picture to teach
  // doc: the learner's own material (a PDF's or text file's words), built into a lesson in its own words
  const [att, setAtt] = useState<{ pics: string[]; video: boolean; design: boolean; doc?: { name: string; text: string } }>();
  const [status, setStatus] = useState("");
  const [recording, setRecording] = useState<() => Promise<Blob>>();
  const list = useRef<HTMLDivElement>(null), file = useRef<HTMLInputElement>(null), input = useRef<HTMLTextAreaElement>(null);
  const [copied, setCopied] = useState(-1);
  const [story, setStory] = useState<{ brief: string; source?: string; image?: string }>(); // the create dialog, open
  useEffect(() => { if (newStory?.pending) { if (!disabled && !session.busy) setStory({ brief: "" }); newStory.done(); } }, [newStory?.pending]);
  const { messages, busy } = session;
  // V3.01 LI-2/LI-6: the true AI state of this chat (no timer steps); it also sets the backdrop's mood
  const ai = useAiState(session);
  const last = messages.at(-1);
  const pill = ai.status || (last?.role === "tutor" && !last.error && !busy ? "Done" : "");
  const [check, setCheck] = useState<number>(); // the answer whose Quick check is open

  // AC.02: follow a new answer only until its question reaches the top, so a long answer is read from its start (the
  // browser stops at the end of a shorter one). Once the reader scrolls or presses in the list, it stays put until the next question.
  const held = useRef(false), hold = () => { held.current = true; };
  const question = messages.findLastIndex((m) => m.role === "user");
  const placed = useRef(false); // a stored chat opens at its latest question at once; only what arrives later glides
  useEffect(() => { held.current = false; }, [question]);
  useEffect(() => {
    const el = list.current, q = el && [...el.querySelectorAll(".tutor-msg.from-user")].at(-1);
    if (!el || held.current) return;
    el.scrollTo({ top: q ? q.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop - 8 : el.scrollHeight, behavior: placed.current ? "smooth" : "instant" });
    placed.current = true;
  }, [messages.length, messages.at(-1)?.text, messages.at(-1)?.parts?.length, busy]);

  const send = (words = text) => {
    if (busy || (!words.trim() && !att)) return;
    // a long paste is the learner's own lesson material, not a question
    const pasted = !att?.doc && words.trim().length > LONG && !codeMessage(words) ? { name: "Pasted text", text: words } : undefined;
    if (att?.design) void session.reference(att.pics, words);
    else if (att?.pics.length) { setStory({ brief: words.trim().slice(0, 500), image: att.pics[0] }); setAtt(undefined); setStatus(""); return; } // Q2: a picture starts a story, explicitly
    else void session.ask(pasted ? "" : words, undefined, att?.doc ?? pasted);
    setText(""); setAtt(undefined); setStatus("");
  };
  const attach = async (blob?: File | null) => {
    if (blob && !blob.type.startsWith("image/") && !blob.type.startsWith("video/")) {
      setStatus("Reading the document…");
      try {
        const got = await readDoc(blob);
        if ("picture" in got) { setAtt({ pics: [got.picture], video: false, design: false }); setStatus("This PDF has no text, so I will read its first page as a picture."); }
        else if (got.text.trim()) { setAtt({ pics: [], video: false, design: false, doc: { name: blob.name, text: got.text } }); setStatus("I will answer from this document, in its words. Add a question if you like, then send."); }
        else setStatus("That document has no text I can read.");
      } catch { setStatus("That document could not be opened. Try a PDF, TXT or MD file."); }
      return;
    }
    if (blob?.type.startsWith("video/")) {
      setStatus("Reading the video…");
      try { setAtt({ pics: await videoFrames(blob), video: true, design: true }); setStatus("I will copy this video's design. Add a note if you like, then send."); }
      catch { setStatus("That video could not be opened here. Try an MP4 or a screenshot."); }
      return;
    }
    if (!blob?.type.startsWith("image/")) return;
    try { setAtt({ pics: [await shrinkImage(blob)], video: false, design: false }); setStatus("Pictures can start a visual story: send to open Create visual story."); } catch { setStatus("That picture could not be opened."); }
  };
  const mic = async () => {
    if (recording) { // second press: stop, turn the clip into words, and send them
      setRecording(undefined); await hear(await recording());
      return;
    }
    try { const stop = await recordVoice(); setRecording(() => stop); setStatus("Recording… press the mic again to send."); }
    catch { setStatus("The microphone is not available. Allow it in the browser, or type instead."); }
  };
  const hear = async (clip: Blob) => {
    setStatus("Listening to your clip…");
    try { const words = await transcribe(transcribeUrl, clip, post); if (words) send(words); else setStatus("I did not catch any words. Try again."); }
    catch (e) { setStatus(e instanceof Error ? e.message : "I could not hear that."); }
  };
  useEffect(() => {
    if (!incoming) return;
    if (incoming.clip) void hear(incoming.clip);
    else if (incoming.file) { setText(incoming.text); void attach(incoming.file); } // shown in the composer; the learner sends it
  }, [incoming]);
  const lastReady = messages.findLastIndex((m) => m.ready);
  const asked = (i: number) => messages.slice(0, i).findLast((m) => m.role === "user")?.text ?? ""; // the question an answer replies to

  return (
    <section className="tutor-chat" aria-label="AI Chat">
      {pill && !disabled && <p className="tutor-state" data-state={ai.state} role="status">{pill}</p>}
      <div className="tutor-messages" ref={list} aria-live="polite" onWheel={hold} onTouchMove={hold} onPointerDown={hold} onKeyDown={hold}>
        {!messages.length && !disabled && <div className="tutor-welcome"><h2>What should I draw for you?</h2>
          <div className="tutor-ideas">{IDEAS.map((idea) => <button key={idea} type="button" onClick={() => send(idea)} disabled={busy}>{idea}</button>)}</div></div>}
        {!messages.length && <p className="tutor-hint">Ask anything: &ldquo;How does a CDN cache work?&rdquo; Your chat is private. When an answer is ready, choose Create visual story to turn it into a story on the canvas.{exports && <> Then say &ldquo;export as MP4 4K 60fps&rdquo;, &ldquo;save as PDF&rdquo; or &ldquo;download PNG&rdquo;.</>}</p>}
        {messages.map((m, i) => (
          <Fragment key={i}>
          <div className={`tutor-msg from-${m.role}${m.error ? " error" : ""}`}>
            {m.doc && <i className="tutor-doc">{m.doc}</i>}
            {m.image ? <img src={m.image} alt="Picture you sent" /> : m.pic ? <i>🖼 picture</i> : null}
            {m.title && !m.parts?.length && <b>{m.title}</b>}
            {m.parts?.length ? <Parts parts={m.parts} run={session.rerun} /> : m.text && (m.role === "tutor" ? blocks(m.text).map((b, k) => b.head ? <h4 key={k} className="tutor-h">{b.text}</h4> : <p key={k}>{b.text}</p>) : <Said text={m.text} />)}
            {m.role === "tutor" && busy && i === messages.length - 1 && !m.file && (m.text || m.parts?.length ? <p className="tutor-typing">{session.building ? "Preparing the visual" : "Writing"}<b aria-hidden className="tutor-dots"><span /><span /><span /></b></p> : <Steps state={ai.state} status={ai.status} />)}
            {m.ready && i === lastReady && ( // a story is on the canvas: play it
              <div className="tutor-ready">
                <button className="tutor-play" onClick={() => { onBoard?.(); void session.replay([]); }} disabled={busy}><svg width="11" height="11" viewBox="0 0 12 12" fill="currentColor" aria-hidden style={{ marginRight: 7 }}><path d="M3 1.8v8.4L10 6z" /></svg>Play story</button>
                {!disabled && session.designed(m.lesson) && ( // a design made for this story: keep its look, or draw it another way (V3.04)
                  <div className="tutor-design" role="group" aria-label="Story design">
                    <button type="button" className="tutor-quick" onClick={() => { onBoard?.(); void session.redesign(m.lesson); }} disabled={busy || session.designing}>{session.designing ? "Designing…" : "New design"}</button>
                    <button type="button" className="tutor-quick" aria-pressed={session.kept(m.lesson)} onClick={() => session.keepDesign(m.lesson)} disabled={busy || session.designing || session.kept(m.lesson)} title="Keep this look, and make more like it">{session.kept(m.lesson) ? "Design kept" : "Keep design"}</button>
                  </div>
                )}
              </div>
            )}
            {!disabled && m.role === "tutor" && !m.error && !m.lesson && !m.file && !!m.parts?.length && !(busy && i === messages.length - 1) && ( // an answer: make a story of it, explicitly
              <div className="tutor-ready tutor-answer-acts"><button className="tutor-create" onClick={() => setStory({ brief: asked(i).slice(0, 500), source: answerSource(m) })} disabled={busy}>Create visual story</button>
                {quizzesOf(m.parts).length > 0 && <button type="button" className="tutor-quick" onClick={() => setCheck(i)} disabled={busy}>Quick check</button>}</div>
            )}
            {m.file && ( // an export, ready: a look at it, what it is, and the download
              <div className="tutor-file">
                {m.file.kind === "mp4" ? <video src={m.file.url} controls playsInline preload="metadata" aria-label="Preview of the video" />
                  : m.file.kind === "pdf" ? <div className="tutor-file-pdf" aria-hidden="true">PDF</div>
                  : <img src={m.file.url} alt="Preview of the picture" />}
                <span className="tutor-file-name" title={m.file.name}>{m.file.name}</span>
                <ul className="tutor-file-details">{m.file.details.map((d) => <li key={d}>{d}</li>)}</ul>
                <a className="tutor-download" href={m.file.url} download={m.file.name}>
                  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19h14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  Download {m.file.kind.toUpperCase()}
                </a>
              </div>
            )}
          </div>
          {m.role === "user" && m.text && ( // under a question: copy it, put it back in the box to change, or ask it again
            <div className="tutor-msg-acts">
              <button type="button" aria-label="Copy" title={copied === i ? "Copied" : "Copy"} onClick={() => void navigator.clipboard?.writeText(m.text).then(() => { setCopied(i); setTimeout(() => setCopied(-1), 1500); })}>
                {copied === i ? <Icon d="M5 12.5l4.5 4.5L19 7" /> : <Icon d={COPY} />}</button>
              {!disabled && !m.text.startsWith(STORY_LABEL) && <> {/* both ask again (not on a story request: that would ask the chat), so a learner who cannot ask gets Copy only */}
                <button type="button" aria-label="Edit" title="Edit" disabled={busy} onClick={() => { setText(m.text); input.current?.focus(); }}><Icon d={EDIT} /></button>
                <button type="button" aria-label="Retry" title="Ask again" disabled={busy} onClick={() => void session.ask(m.text, m.image)}><Icon d={RETRY} /></button>
              </>}
            </div>
          )}
          </Fragment>
        ))}
      </div>
      {disabled ? <p className="tutor-status tutor-disabled" role="status">{disabled}</p> : <form onSubmit={(e) => { e.preventDefault(); send(); }}>
        {att && (
          <div className="tutor-attach-row">
            <div className="tutor-attachment">
              {att.doc && <span className="tutor-doc">📄 {att.doc.name}</span>}
              {att.pics.map((p, i) => <img key={i} src={p} alt={att.video ? `Video frame ${i + 1}` : "Picture to send"} />)}
              <button type="button" onClick={() => { setAtt(undefined); setStatus(""); }} aria-label={att.video ? "Remove video" : att.doc ? "Remove document" : "Remove picture"}><svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg></button>
            </div>
            {att.doc ? <span className="tutor-status">Your lesson material</span> : att.video ? <span className="tutor-status">Design reference</span>
              : <label className="tutor-status"><input type="checkbox" checked={att.design} onChange={(e) => setAtt({ ...att, design: e.target.checked })} /> Copy this design</label>}
          </div>
        )}
        {status && <p className="tutor-status" role="status">{status}</p>}
        <div className="tutor-compose">
          {/* one pill: +, the text and the mic, the send beside it (Home and the phone app use the same order) */}
          <div className="tutor-field focus-host">
          <button type="button" onClick={() => file.current?.click()} aria-label="Attach a picture or video" title="Attach a PDF or text file to ask about, a picture to start a story, or a picture or video of a design you like"><Icon d={PLUS} /></button>
          <textarea ref={input} aria-label="Message" rows={1} maxLength={12000} value={text} placeholder="Ask anything…" onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
            onPaste={(e) => { const f = [...e.clipboardData.files].find((x) => x.type.startsWith("image/")); if (f) { e.preventDefault(); void attach(f); } }} />
          <input ref={file} type="file" accept="image/*,video/*,application/pdf,.pdf,.txt,.md,text/plain,text/markdown" hidden onChange={(e) => { void attach(e.target.files?.[0]); e.target.value = ""; }} />
          <button type="button" onClick={mic} aria-label={recording ? "Stop and send voice" : "Speak"} aria-pressed={!!recording} className={recording ? "on" : ""} title="Speak"><Icon d={MIC} /></button>
          </div>
          {busy
            ? <button type="button" onClick={() => { session.stop(); stopSpeaking(); }} aria-label="Stop" className="primary"><Icon d={STOP} /></button>
            : <button type="submit" aria-label="Send" className="primary" disabled={!text.trim() && !att}><Icon d={SEND} /></button>}
        </div>
        {!newStory && <button type="button" className="tutor-new-story" onClick={() => setStory({ brief: "" })} disabled={busy}>New story</button>}
      </form>}
      {check !== undefined && quizzesOf(messages[check]?.parts).length > 0 && <QuickCheck quizzes={quizzesOf(messages[check].parts)} onClose={() => setCheck(undefined)} />}
      {story && !disabled && <StoryDialog init={story} shape={session.shape} busy={busy} onClose={() => setStory(undefined)} onCreate={(r) => { setStory(undefined); onBoard?.(); void session.createStory(r); }} />}
    </section>
  );
}

// Create visual story (C1 S2): the brief, a read-only preview of exactly the source text that is sent, the style, the
// page shape and an optional picture. Nothing else from the chat or this device's memory goes with it.
const OWN = ["whiteboard", "creative"];
// V3.03 U1.2: the UI-25 select (a Lit element the v2 workspace registers), not the native one with its OS menu and focus ring
type Picked = CustomEvent<{ value: string }>;
const Select = "uic-select" as unknown as ElementType<{ label: string; value: string; children: ReactNode; "aria-describedby"?: string; "onuic-change": (e: Picked) => void }>;

function StoryDialog({ init, shape, busy, onClose, onCreate }: { init: { brief: string; source?: string; image?: string }; shape: PageShape; busy: boolean; onClose: () => void; onCreate: (r: StoryRequest) => void }) {
  const ref = useRef<HTMLDialogElement>(null), file = useRef<HTMLInputElement>(null);
  const [brief, setBrief] = useState(init.brief), [use, setUse] = useState(!!init.source), [style, setStyle] = useState(""), [aspect, setAspect] = useState<PageShape>(shape), [length, setLength] = useState<StoryLength>("standard");
  const [image, setImage] = useState(init.image), [note, setNote] = useState("");
  useEffect(() => { const d = ref.current; if (d && !d.open) { if (d.showModal) d.showModal(); else d.setAttribute("open", ""); } }, []); // modal: focus stays inside, Escape closes
  const source = use ? init.source : undefined, ok = !!(brief.trim() || image || source) && !busy;
  return (
    <dialog ref={ref} className="tutor-story" aria-labelledby="tutor-story-title" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); if (ok) onCreate({ brief, ...(source && { source }), ...(style && { style }), shape: aspect, length, ...(image && { image }) }); }}>
        <h2 id="tutor-story-title">Create visual story</h2>
        <label>Brief<textarea rows={3} maxLength={500} value={brief} placeholder="What should the story show?" onChange={(e) => setBrief(e.target.value)} /></label>
        {init.source && <fieldset>
          <legend>Source</legend>
          <label className="tutor-switch"><input type="checkbox" checked={use} onChange={(e) => setUse(e.target.checked)} /> Use this answer</label>
          {use && <textarea readOnly rows={6} value={init.source} aria-label="Source text that will be sent" />}
          <small className="tutor-muted">Only the brief{use ? ", this text" : ""} and the choices below are sent. Your other messages and preferences stay private.</small>
        </fieldset>}
        <div className="tutor-story-row">
          <div className="tutor-story-field"><span aria-hidden="true">Style</span><Select label="Style" value={style} onuic-change={(e: Picked) => setStyle(e.detail.value)}>
            <option value="">Best fit</option><option value="whiteboard">Paper</option><option value="creative">Motion graphics</option>
            {Object.entries(STYLES).filter(([id]) => !OWN.includes(id)).map(([id, s]) => <option key={id} value={id}>{s.name}</option>)}
          </Select></div>
          <div className="tutor-story-field"><span aria-hidden="true">Aspect</span><Select label="Aspect" value={aspect} onuic-change={(e: Picked) => setAspect(e.detail.value as PageShape)}>
            <option value="landscape">16:9</option><option value="portrait">9:16</option><option value="square">1:1</option>
          </Select></div>
          <div className="tutor-story-field"><span aria-hidden="true">Length</span><Select label="Length" value={length} aria-describedby="tutor-story-length" onuic-change={(e: Picked) => setLength(e.detail.value as StoryLength)}>
            <option value="short">Short</option><option value="standard">Standard</option>
          </Select></div>
        </div>
        <small id="tutor-story-length" className="tutor-muted">Short is about 4 scenes, Standard about 6. A guide for the story, not an exact video length.</small>
        <div className="tutor-story-pic">
          {image ? <><img src={image} alt="Picture for the story" /><button type="button" onClick={() => setImage(undefined)}>Remove picture</button></>
            : <button type="button" onClick={() => file.current?.click()}>Add a picture</button>}
          <input ref={file} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) try { setImage(await shrinkImage(f)); setNote(""); } catch { setNote("That picture could not be opened."); } }} />
          {note && <span className="tutor-status" role="status">{note}</span>}
        </div>
        <footer>
          <button type="button" onClick={() => ref.current?.close()}>Cancel</button>
          <button type="submit" className="tutor-play" disabled={!ok}>Create story</button>
        </footer>
      </form>
    </dialog>
  );
}
