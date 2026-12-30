// The chat, the React Native twin of libs/ui-web/src/Chat.tsx: type, speak (recorded, then turned into words on the
// server: hold the mic, a live waveform shows, release sends) or attach a picture (taught from, or read as a design to copy). Replies stream in while the canvas draws.
// A header with the sidebar button and, on the right, New board and the board; the composer floats over the messages:
// a Clear Glass field with add (picture, document, new story) and the mic, and the send button beside it.
// Not here: PDF/text documents and video (they need a document picker and PDF.js). Exports: PNG, JPG, PDF (export.ts); MP4 in the web app.
import { useEffect, useRef, useState } from "react";
import { Alert, Animated, Easing, Image, LayoutAnimation, Modal, PanResponder, PixelRatio, ScrollView, Share, StyleSheet, Text, TextInput, View, type ScrollViewInstance, type TextInputInstance } from "react-native";
import { RecordingPresets, getRecordingPermissionsAsync, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from "expo-audio";
import { answerSource, blocks, codeMessage, quizzesOf, type AiState, type Msg, type QuizPart, type Session } from "@nx-learning/canvas-core";
import { shareFile } from "./export.ts";
import { partsText } from "@nx-learning/canvas-core";
import Parts, { QuickCheck } from "./parts.tsx";
import { haptic } from "./haptics.ts";
import { useAiState } from "./living.tsx";
import { VOICE, pickDoc, pickPicture, stopSpeaking, transcribe } from "./platform.ts";
import { C, themed } from "./theme.ts";
import { confirmNewBoard } from "./sidebar.tsx";
import { Enter, Fade, Glass, Icon, SHADOW, Tap, Toggle, useMotion, type IconName } from "./ui.tsx";
import StorySheet, { type StoryInit } from "./story.tsx";
import { VoiceMode, Waveform, clock, level, type VoicePhase } from "./voice.tsx";

const IDEAS: [IconName, string, string][] = [["sparkle", "Explain 9 AI Engineering Concepts", C.learning], ["canvas", "How does a CDN work?", C.accent], ["note", "Explain photosynthesis for kids", C.mint], ["follow", "How does a letter travel by post?", C.sun]];

const GUTTER = 16; // one left and right edge for the header, the messages and the composer (UI-23 20c)

const NO_MIC = "The microphone is not allowed. Allow it in Settings, or type instead.";
const CANCEL = 70; // points slid left on the mic that cancel the recording
const LONG = 500; // characters: a longer message is lesson material

// V3.01 LI-6: the one state word over the answers (UI-23 20c "Answering", 20g "Done"): while busy the AI state's own
// text (spec 01 §4.3), after it the last answer's outcome; nothing before the first question
function stateLabel(state: AiState, status: string, busy: boolean, messages: readonly Msg[]): string {
  if (busy || state !== "idle") return status;
  const last = messages.findLast((m) => m.role === "tutor");
  return last && !last.error && (last.ready || !!last.parts?.length || !!last.text) ? "Done" : "";
}

// AC.04 R8: the learner's code is folded under its size; the words stay in view
function Said({ text }: { text: string }) {
  const [open, setOpen] = useState(false), c = codeMessage(text);
  if (!c) return <Text style={s.userText}>{text}</Text>;
  const size = `Your code, ${c.lines} line${c.lines > 1 ? "s" : ""}`;
  return (
    <View>
      <Tap label={`${size}. ${open ? "Hide" : "Show"}`} style={s.codeTap} onPress={() => setOpen(!open)}><Text style={[s.userText, s.codeSize]}>{size}</Text></Tap>
      {open && <Text style={[s.userText, s.codeText]} selectable>{c.code}</Text>}
      {!!c.words && <Text style={s.userText}>{c.words}</Text>}
    </View>
  );
}

// top, bottom: the status bar's and the home bar's (or the keyboard's) height. The messages fill the whole screen and
// scroll on under the frosted status bar, the transparent header and the floating composer
// onHold: a finger is on the mic (the app stops the page swipe so a drag on the mic cannot become a swipe)
// disabled: why the member cannot ask (a Viewer, an AI edit preview open): no composer, the history stays (web Chat)
// ask: a question typed on Home: sent once the chat opens (or put in the box when the member cannot ask here)
// incoming: what came with it from Home: a picture or document is put in the composer, a voice clip is heard and sent
export default function Chat({ session, top = 0, bottom = 0, disabled, ask, incoming, onMenu, onBoard, onHold }: { session: Session; top?: number; bottom?: number; disabled?: string; ask?: string; incoming?: { pic?: string; doc?: { name: string; text: string }; clip?: string }; onMenu: () => void; onBoard: () => void; onHold?: (on: boolean) => void }) {
  const [story, setStory] = useState<StoryInit>(); // Create visual story, open (C1: a story is made only there)
  const [dock, setDock] = useState(120); // the floating composer's height: the messages scroll under it
  const [text, setText] = useState("");
  const [att, setAtt] = useState<{ pic: string; design: boolean } | { doc: { name: string; text: string } }>();
  const [status, setStatus] = useState("");
  // hold to talk: "rec" while the finger is down, "words" while the clip turns into words; cancel: slid left
  const [talk, setTalk] = useState<"idle" | "rec" | "words">("idle"), [cancel, setCancel] = useState(false), [levels, setLevels] = useState<number[]>([]);
  const [voice, setVoice] = useState<VoicePhase>(), [said, setSaid] = useState(""); // voice mode: open while set
  const voiceLevel = useRef(new Animated.Value(0)).current;
  const recorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true });
  const heard = useAudioRecorderState(recorder, 70);
  const hold = useRef({ down: false, x: 0, cancel: false, talk: "idle" as typeof talk }); hold.current.talk = talk;
  useEffect(() => {
    const l = level(heard.metering);
    if (talk === "rec") setLevels((x) => [...x.slice(-60), l]);
    if (voice === "listen") Animated.timing(voiceLevel, { toValue: l, duration: 90, useNativeDriver: true }).start();
  }, [heard.durationMillis]);
  const ease = () => LayoutAnimation.configureNext(LayoutAnimation.create(220, "easeInEaseOut", "opacity"));
  const list = useRef<ScrollViewInstance>(null), input = useRef<TextInputInstance>(null);
  const { messages, busy } = session;
  const [before] = useState(messages.length); // only messages that arrive while the chat is open move in
  // AC.02: follow a new answer only until its question reaches the top, so a long answer is read from its start; a shorter
  // one stops at its end. Once the reader drags the list, it stays put until the next question.
  const held = useRef(false), view = useRef({ question: 0, content: 0, height: 0 });
  const question = messages.findLastIndex((m) => m.role === "user");
  useEffect(() => { held.current = false; }, [question]);
  const follow = (seen: Partial<typeof view.current>) => {
    const v = Object.assign(view.current, seen);
    if (messages.length && !held.current && v.height) list.current?.scrollTo({ y: Math.max(0, Math.min(v.content - v.height, question < 0 ? Infinity : v.question - top - 70)), animated: true }); // top + 70: the list's top padding, under the header
  };
  const { state, status: aiText } = useAiState(session);
  const label = stateLabel(state, aiText, busy, messages);
  const [check, setCheck] = useState<QuizPart[]>(); // the Quick check open on an answer's quiz parts

  const send = (words = text) => {
    if (busy || (!words.trim() && !att)) return;
    const pasted = words.trim().length > LONG && !codeMessage(words) ? { name: "Pasted text", text: words } : undefined;
    if (att && "doc" in att) void session.ask(words, undefined, att.doc); // answered from the document, in its words
    else if (att?.design) void session.reference([att.pic], words);
    else if (att) { setStory({ brief: words.trim().slice(0, 500), image: att.pic }); setAtt(undefined); setStatus(""); return; } // Q2: a picture starts a story, explicitly
    else void session.ask(pasted ? "" : words, undefined, pasted);
    haptic("chat.send");
    setText(""); setAtt(undefined); setStatus("");
  };
  const asked0 = useRef(false);
  useEffect(() => {
    if (asked0.current) return; asked0.current = true;
    if (incoming?.pic) { setAtt({ pic: incoming.pic, design: false }); setText(ask ?? ""); setStatus("Pictures can start a visual story: send to open Create visual story."); return; }
    if (incoming?.doc) { setAtt({ doc: incoming.doc }); setText(ask ?? ""); setStatus("I will answer from this document, in its words. Add a question if you like, then send."); return; }
    // after the app has set this project's transcribe route (a parent's effect runs after this one)
    if (incoming?.clip && !disabled) { const uri = incoming.clip; setTimeout(() => void hear(uri), 0); return; }
    if (!ask) return;
    if (disabled || busy) { setText(ask); return; }
    // once the saved chat is in: its load replaces the messages, so a question asked before it was lost (this effect runs before the load starts)
    setTimeout(() => void (session.loading ?? Promise.resolve()).then(() => send(ask)), 0);
  }, []);
  const picture = async () => {
    try { const pic = await pickPicture(); if (pic) { setAtt({ pic, design: false }); setStatus("Pictures can start a visual story: send to open Create visual story."); } }
    catch { setStatus("That picture could not be opened."); }
  };
  const document = async () => { // the web's copy, word for word
    try {
      const doc = await pickDoc(() => setStatus("Reading the document…"));
      if (!doc) setStatus("");
      else if (doc.text.trim().length > 20) { setAtt({ doc }); setStatus("I will answer from this document, in its words. Add a question if you like, then send."); }
      else setStatus("That document has no text I can read.");
    } catch { setStatus("That document could not be opened. Try a PDF, TXT or MD file."); }
  };
  const attach = () => Alert.alert("Add", undefined, [{ text: "Picture", onPress: () => void picture() }, { text: "Document (PDF, TXT, MD)", onPress: () => void document() }, ...(busy ? [] : [{ text: "New story", onPress: () => setStory({ brief: "" }) }]), { text: "Cancel", style: "cancel" as const }]);
  // the mic: "ok" allowed already; "asked" the iOS prompt just showed (allowed now, but it took the touch); "no"
  const allowed = async () => (await getRecordingPermissionsAsync()).granted ? "ok" : (await requestRecordingPermissionsAsync()).granted ? "asked" : "no";
  const record = async () => { stopSpeaking(); await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true }); await recorder.prepareToRecordAsync(); recorder.record(); };
  const hear = async (uri: string) => { // a recording, turned into words on the server and sent
    ease(); setTalk("words");
    try {
      const words = await transcribe(uri);
      ease(); setTalk("idle");
      if (words.trim()) send(words); else setStatus("I did not catch any words. Try again.");
    } catch (e) { ease(); setTalk("idle"); setStatus(e instanceof Error ? e.message : "I could not hear that."); }
  };
  const stopRec = async () => { try { await recorder.stop(); } catch { /* already stopped */ } return recorder.uri; };

  // hold to talk: down starts, a slide left past CANCEL turns it red (let go there: nothing is sent), up sends
  const holdStart = async (x: number) => {
    hold.current = { ...hold.current, down: true, x, cancel: false }; setCancel(false); setStatus(""); onHold?.(true);
    try {
      const ok = await allowed();
      if (ok !== "ok") { hold.current.down = false; onHold?.(false); if (ok === "no") setStatus(NO_MIC); return; }
      if (!hold.current.down) return; // let go before the mic was ready: a tap, not a hold
      await record();
      if (!hold.current.down) { await stopRec(); return; }
      setLevels([]); ease(); setTalk("rec");
    } catch { hold.current.down = false; onHold?.(false); setStatus("The microphone is not available here. Type instead."); }
  };
  const holdMove = (x: number) => { if (hold.current.talk !== "rec") return; const off = x < hold.current.x - CANCEL; if (off !== hold.current.cancel) { hold.current.cancel = off; setCancel(off); } };
  const holdEnd = async () => {
    const was = hold.current.down; hold.current.down = false; onHold?.(false);
    if (!was) return;
    if (hold.current.talk !== "rec") { setStatus("Hold to talk"); return; } // a quick tap
    const long = (heard.durationMillis ?? 0) > 500;
    const uri = await stopRec();
    if (hold.current.cancel || !long) { ease(); setTalk("idle"); setCancel(false); return; }
    if (uri) await hear(uri); else { ease(); setTalk("idle"); }
  };
  // the mic keeps the finger: nothing above it (the page swipe) may take the touch while it is held
  const fns = useRef({ holdStart, holdMove, holdEnd, off: false }); fns.current = { holdStart, holdMove, holdEnd, off: busy || talk === "words" };
  const mic = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => !fns.current.off,
    onPanResponderGrant: (e) => void fns.current.holdStart(e.nativeEvent.pageX),
    onPanResponderMove: (e) => fns.current.holdMove(e.nativeEvent.pageX),
    onPanResponderRelease: () => void fns.current.holdEnd(),
    onPanResponderTerminate: () => void fns.current.holdEnd(),
    onPanResponderTerminationRequest: () => false,
  })).current;

  // voice mode: tap the orb to talk, tap again to send; the words show, then the tutor answers on the board
  const orb = async () => {
    if (voice === "listen") {
      setVoice("words"); Animated.timing(voiceLevel, { toValue: 0, duration: 200, useNativeDriver: true }).start();
      const uri = await stopRec();
      try { const words = uri ? (await transcribe(uri)).trim() : ""; setSaid(words || "I did not catch any words. Try again."); setVoice("ready"); if (words) send(words); }
      catch (e) { setSaid(e instanceof Error ? e.message : "I could not hear that."); setVoice("ready"); }
      return;
    }
    try {
      if ((await allowed()) === "no") { setSaid(NO_MIC); return; }
      await record(); setSaid(""); setVoice("listen");
    } catch { setSaid("The microphone is not available here."); }
  };
  const closeVoice = async () => { if (voice === "listen") await stopRec(); voiceLevel.setValue(0); setVoice(undefined); setSaid(""); };
  const lastReady = messages.findLastIndex((m) => m.ready);
  const asked = (i: number) => messages.slice(0, i).findLast((m) => m.role === "user")?.text ?? ""; // the question an answer replies to
  const retry = (i: number) => { const asked = messages.slice(0, i).findLast((m) => m.role === "user"); if (asked?.text) send(asked.text); };

  return (
    <View style={s.chat}>
      <ScrollView ref={list} style={s.list} keyboardDismissMode="on-drag" alwaysBounceVertical contentContainerStyle={[{ gap: 10, paddingHorizontal: GUTTER, paddingTop: top + 70, paddingBottom: dock + 16 }, !messages.length && { flexGrow: 1 }]}
        onLayout={(e) => follow({ height: e.nativeEvent.layout.height })} onContentSizeChange={(_, content) => follow({ content })} onScrollBeginDrag={() => { held.current = true; }} onScrollToTop={() => { held.current = true; }}
        keyboardShouldPersistTaps="handled">
        {!!label && <View style={s.stateBox}><Text style={s.state} accessibilityLiveRegion="polite" accessibilityRole="text">{label}</Text></View>}
        {!messages.length && (
          <View style={s.welcome}>
            <View style={s.badge}><Icon name="draw" size={30} color={C.indicator} width={2} /></View>
            <Text style={s.hello}>What should I draw for you?</Text>
            <Text style={s.helloSub}>Ask anything. Your chat is private. When an answer is ready, choose Create visual story to turn it into a story on the canvas.</Text>
            <View style={s.ideas}>
              {IDEAS.map(([icon, idea, tint], i) => (
                <Enter key={idea} index={i}><Tap label={idea} style={[s.idea, SHADOW]} onPress={() => send(idea)} disabled={busy}>
                  <View style={[s.ideaIcon, { backgroundColor: tint + "1f" }]}><Icon name={icon} size={20} color={tint} /></View>
                  <Text style={s.ideaText}>{idea}</Text>
                </Tap></Enter>
              ))}
            </View>
          </View>
        )}
        {messages.map((m, i) => (
          m.error ? (
            <View key={i} style={s.errorCard} accessibilityRole="alert">
              <View style={s.errorHead}><Icon name="alert" size={18} color={C.error} /><Text style={s.errorTitle}>{m.title ?? "That did not work"}</Text></View>
              {!!m.text && <Text style={s.errorText}>{m.text}</Text>}
              {i === messages.length - 1 && !busy && messages.slice(0, i).some((x) => x.role === "user" && x.text) && (
                <Tap label="Try again" style={s.retry} onPress={() => retry(i)}><Icon name="replay" size={16} color={C.text} /><Text style={s.retryText}>Try again</Text></Tap>
              )}
            </View>
          ) :
          <Enter key={i} still={i < before} style={m.role === "user" ? s.turn : undefined} onLayout={i === question ? (e) => follow({ question: e.nativeEvent.layout.y }) : undefined}>
          <View style={[s.msg, m.role === "user" ? s.user : m.role === "note" ? s.note : s.tutor]}>
            {m.doc && <Text style={s.muted}>📄 {m.doc}</Text>}
            {m.image ? <Image source={{ uri: m.image }} style={s.pic} accessibilityLabel="Picture you sent" /> : m.pic ? <Text style={s.muted}>Picture</Text> : null}
            {m.title && !m.parts?.length && <Text style={s.title}>{m.title}</Text>}
            {m.parts?.length ? <Parts parts={m.parts.filter((p) => p.kind !== "quiz")} run={session.rerun} /> : !!m.text && (m.role === "tutor" && !m.error
              ? <View style={{ gap: 10 }}>{blocks(m.text).map((b, k) => <Text key={k} style={b.head ? s.head : s.text}>{b.text}</Text>)}</View>
              : m.role === "user" ? <Said text={m.text} /> : <Text style={m.role === "note" ? s.noteText : s.text}>{m.text}</Text>)}
            {m.role === "tutor" && busy && i === messages.length - 1 && !m.file && <Working label={session.building ? "Preparing the visual" : aiText} />}
            {m.role === "tutor" && !m.error && !m.lesson && !m.file && !!m.parts?.length && !(busy && i === messages.length - 1) && (
              <View style={s.answerActs}>
                {!disabled && ( // an answer: make a story of it, explicitly
                  <Tap label="Create visual story" style={s.drawBtn} onPress={() => setStory({ brief: asked(i).slice(0, 500), source: answerSource(m) })} disabled={busy}>
                    <Text style={s.drawText}>Create visual story</Text>
                  </Tap>
                )}
                {quizzesOf(m.parts).length > 0 && (
                  <Glass small radius={24}><Tap label="Quick check" style={s.checkBtn} onPress={() => setCheck(quizzesOf(m.parts))}><Text style={s.checkText}>Quick check</Text></Tap></Glass>
                )}
              </View>
            )}
            {m.file && (
              <View style={{ gap: 8, marginTop: 6 }}>
                <Text style={s.muted}>{m.file.name} · {m.file.details.join(" · ")}</Text>
                <Tap label={`Share ${m.file.kind.toUpperCase()}`} style={[s.drawBtn, SHADOW]} onPress={() => { if (m.file) void shareFile(m.file); }}>
                  <Text style={s.drawText}>Share {m.file.kind.toUpperCase()}</Text>
                </Tap>
              </View>
            )}
            {m.ready && i === lastReady && (
              <View style={{ gap: 10, marginTop: 4 }}>
                {/* the reply's own actions, quiet outline icons like the Claude app's */}
                {session.held(m.lesson) && ( // the lesson is ready but waits for the learner: one clear way to see it
                  <Tap label="Draw it on the canvas" style={[s.drawBtn, SHADOW]} onPress={() => session.draw(m.lesson)} disabled={busy}>
                    <Icon name="draw" size={20} color={C.onAccent} width={1.8} /><Text style={s.drawText}>Draw it on the canvas</Text>
                  </Tap>
                )}
                <View style={s.acts}>
                  <Tap label="Play lesson" style={s.act} onPress={() => void session.replay([])} disabled={busy}><Icon name="play" size={21} color={C.muted} width={1.6} /></Tap>
                  <Tap label="Share" style={s.act} onPress={() => void Share.share({ message: m.parts?.length ? partsText(m.parts) : [m.title, m.text].filter(Boolean).join("\n\n") })}><Icon name="share" size={21} color={C.muted} width={1.6} /></Tap>
                  <Tap label="Show on the canvas" style={s.act} onPress={() => { session.draw(m.lesson); onBoard(); }}><Icon name="canvas" size={21} color={C.muted} width={1.6} /></Tap>
                  <Tap label="Ask again" style={s.act} onPress={() => retry(i)} disabled={busy}><Icon name="replay" size={21} color={C.muted} width={1.6} /></Tap>
                </View>
                {!disabled && session.designed(m.lesson) && ( // a design made for this story: keep its look, or draw it another way (web: the same two)
                  <View style={s.asks}>
                    <Tap label="New design" style={s.ask} onPress={() => { onBoard(); void session.redesign(m.lesson); }} disabled={busy || session.designing}><Text style={s.askText}>{session.designing ? "Designing…" : "New design"}</Text></Tap>
                    <Tap label={session.kept(m.lesson) ? "Design kept" : "Keep design"} style={s.ask} onPress={() => session.keepDesign(m.lesson)} disabled={busy || session.designing || session.kept(m.lesson)}><Text style={s.askText}>{session.kept(m.lesson) ? "Design kept" : "Keep design"}</Text></Tap>
                  </View>
                )}
                <View style={s.asks}>{m.asks?.map((a) => <Tap key={a} label={a} style={s.ask} onPress={() => send(a)} disabled={busy}><Text style={s.askText}>{a}</Text></Tap>)}</View>
              </View>
            )}
          </View>
          {m.role === "user" && !!m.text && ( // under a question: copy it, put it back in the box to change, or ask it again
            <View style={s.qActs}>
              {/* ponytail: no clipboard module installed: Copy opens the share sheet (it has Copy); expo-clipboard for one tap */}
              <Tap label="Copy" style={s.qAct} onPress={() => void Share.share({ message: m.text })}><Icon name="copy" size={17} color={C.muted} /></Tap>
              <Tap label="Edit" style={s.qAct} onPress={() => { setText(m.text); input.current?.focus(); }} disabled={busy}><Icon name="draw" size={17} color={C.muted} /></Tap>
              <Tap label="Retry" style={s.qAct} onPress={() => void session.ask(m.text, m.image)} disabled={busy}><Icon name="replay" size={17} color={C.muted} /></Tap>
            </View>
          )}
          </Enter>
        ))}
      </ScrollView>
      <Fade at="bottom" height={bottom + 90} solid={bottom + 44} />{/* covers the Ask bar row, so no message shows below or beside it */}
      <Fade at="top" height={top + 78} solid={top + 52} />{/* covers the header row, so text scrolls away under the buttons */}
      <View style={[s.top, { top }]} pointerEvents="box-none">
        <Glass small style={s.topBtn} radius={27}><Tap label="Open the sidebar" style={s.topTap} onPress={onMenu}><Icon name="menu" size={24} color={C.text} /></Tap></Glass>
        <View style={{ flex: 1 }} />
        <Glass small style={s.topBtn} radius={27}><Tap label="Start again" style={s.topTap} onPress={() => confirmNewBoard(session)}><Icon name="compose" size={24} color={C.text} /></Tap></Glass>
      </View>
      {/* the composer floats over the messages (they scroll on under it): a glass field with add and the mic, and the
          send button beside it (UI-23 20c), above the home bar or the keyboard */}
      {disabled && !voice && <View style={[s.dock, { paddingBottom: bottom + 10 }]} onLayout={(e) => setDock(e.nativeEvent.layout.height)}>
        <Glass radius={22}><Text style={[s.status, { padding: 14, textAlign: "center" }]} accessibilityRole="text">{disabled}</Text></Glass>
      </View>}
      {!voice && !disabled && <View style={[s.dock, { paddingBottom: bottom + 10 }]} pointerEvents="box-none" onLayout={(e) => setDock(e.nativeEvent.layout.height)}>
        {!!status && <Text style={s.status} accessibilityLiveRegion="polite">{status}</Text>}
        {att && <Glass small radius={20}>
          {"doc" in att ? (
            <View style={s.attach}>
              <View style={[s.thumb, s.docThumb]}><Icon name="clip" size={20} color={C.text} /></View>
              <Text style={[s.muted, { flex: 1 }]} numberOfLines={1}>{att.doc.name}</Text>
              <Tap label="Remove document" style={s.remove} onPress={() => { setAtt(undefined); setStatus(""); }}><Icon name="close" size={18} /></Tap>
            </View>
          ) : (
            <View style={s.attach}>
              <Image source={{ uri: att.pic }} style={s.thumb} accessibilityLabel="Picture to send" />
              <Tap label="Copy this design" selected={att.design} style={s.copyRow} onPress={() => setAtt({ ...att, design: !att.design })}>
                <Text style={[s.muted, { flex: 1 }]}>Copy this design</Text><Toggle on={att.design} color={C.learning} />
              </Tap>
              <Tap label="Remove picture" style={s.remove} onPress={() => { setAtt(undefined); setStatus(""); }}><Icon name="close" size={18} /></Tap>
            </View>
          )}
        </Glass>}
        <View style={s.bar}>
          <Glass radius={28} style={{ flex: 1 }}>
            <View style={s.field}>
              <Tap label="Add a picture, a document or a new story" style={s.inBtn} onPress={attach}><Icon name="plus" size={22} color={C.text} /></Tap>
              {talk === "idle"
                ? <TextInput ref={input} style={[s.input, !text && s.inputEmpty]} multiline maxLength={12000} value={text} onChangeText={setText} placeholder={messages.length ? "Ask a follow-up…" : "Ask anything…"} placeholderTextColor={C.muted} accessibilityLabel="Message" />
                : <View style={s.recRow} accessibilityLiveRegion="polite">
                    {/* recording: the time and the live waveform; slid to cancel: both turn red, nothing to read */}
                    <Text maxFontSizeMultiplier={1.1} style={[s.recTime, cancel && { color: C.error }]}>{clock(heard.durationMillis ?? 0)}</Text>
                    {talk === "rec" ? <Waveform levels={levels} color={cancel ? C.error : C.text} /> : <Text style={s.wordsText} numberOfLines={1}>Getting your words…</Text>}
                  </View>}
              {/* hold to talk: down starts, a slide left cancels, up sends (the finger stays on this button the whole time) */}
              {VOICE && <View {...mic.panHandlers} accessible accessibilityRole="button" accessibilityLabel="Hold to talk" accessibilityHint="Hold, speak, and let go to send" hitSlop={8}
                style={[s.inBtn, talk === "rec" && (cancel ? s.micOff : s.micOn), (busy || talk === "words") && { opacity: 0.35 }]}>
                <Icon name={cancel && talk === "rec" ? "trash" : "mic"} size={22} color={talk === "rec" ? C.onStatus : C.text} />
              </View>}
            </View>
          </Glass>
          {busy
            ? <Tap label="Stop" style={[s.go, SHADOW]} onPress={() => { haptic("chat.stop"); session.stop(); stopSpeaking(); }}><Icon name="stop" size={16} color={C.onAccent} fill={C.onAccent} /></Tap>
            : text.trim() || att || !VOICE
              ? <View style={s.goBack}>{/* opaque: a faded Send must not show the message under it */}<Tap label="Send" disabled={!text.trim() && !att} style={[s.go, SHADOW, !text.trim() && !att && { opacity: 0.5 }]} onPress={() => send()}><Icon name="send" size={20} color={C.onAccent} width={2} /></Tap></View>
              : <Tap label="Voice mode" style={[s.go, s.voiceBtn, SHADOW]} onPress={() => { setSaid(""); setVoice("ready"); }}><Icon name="voice" size={22} color={C.onInverse} width={2} /></Tap>}
        </View>
      </View>}
      <Modal visible={!!story && !disabled} presentationStyle="pageSheet" animationType="slide" onRequestClose={() => setStory(undefined)}>
        {story && <StorySheet init={story} shape={session.shape} busy={busy} onClose={() => setStory(undefined)} onCreate={(r) => { haptic("story.create"); setStory(undefined); onBoard(); void session.createStory(r); }} />}
      </Modal>
      <Modal visible={!!check} presentationStyle="fullScreen" animationType="slide" onRequestClose={() => setCheck(undefined)}>
        {check && <QuickCheck quizzes={check} top={top} bottom={bottom} onClose={() => setCheck(undefined)} />}
      </Modal>
      {voice && <VoiceMode phase={voice === "ready" && busy ? "think" : voice} said={said} level={voiceLevel} mode="Chat" bottom={bottom}
        onOrb={() => void orb()} onMode={() => undefined} onClose={() => void closeVoice()} />}
    </View>
  );
}

// working, like the Claude app: three pulsing dots and the AI state's one true line (spec 01 §4.3: Thinking, Answering,
// Weaving, N scenes ready). No timer moves the words on (F-04 retired); under Reduce Motion the dots hold still
function Working({ label }: { label: string }) {
  const beat = useRef(new Animated.Value(0)).current, { reduceMotion } = useMotion();
  useEffect(() => {
    if (reduceMotion) { beat.setValue(0.5); return; }
    const a = Animated.loop(Animated.timing(beat, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.ease), useNativeDriver: true })); a.start(); return () => a.stop();
  }, [beat, reduceMotion]);
  const dot = (k: number) => ({ opacity: beat.interpolate({ inputRange: [0, (k + 1) / 4, 1], outputRange: [0.25, 1, 0.25] }) });
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={label} style={s.workingRow}>
      <View style={s.dots}>{[0, 1, 2].map((k) => <Animated.View key={k} style={[s.pulse, dot(k)]} />)}</View>
      <Text style={s.workingText} numberOfLines={1}>{label}</Text>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  chat: { flex: 1 }, // V3.01: transparent over the Flow backdrop the app draws behind the chat page
  list: { flex: 1 },
  welcome: { flex: 1, justifyContent: "center", gap: 10, paddingVertical: 20 },
  badge: { width: 60, height: 60, borderRadius: 20, backgroundColor: C.accentSoft, alignItems: "center", justifyContent: "center", marginBottom: 4 },
  hello: { fontSize: 28, lineHeight: 34, fontWeight: "800", color: C.text, letterSpacing: -0.5 },
  helloSub: { fontSize: 15, lineHeight: 22, color: C.muted, marginBottom: 10 },
  ideas: { gap: 10 },
  idea: { flexDirection: "row", justifyContent: "flex-start", gap: 12, padding: 12, borderRadius: 16, backgroundColor: C.surface },
  ideaIcon: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  ideaText: { flex: 1, color: C.text, fontSize: 15, fontWeight: "600" },
  msg: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 20, maxWidth: "88%", gap: 4 },
  user: { alignSelf: "flex-end", backgroundColor: C.inverse, borderRadius: 22, paddingHorizontal: 16, paddingVertical: 12 },
  tutor: { alignSelf: "stretch", maxWidth: "100%", paddingHorizontal: 0 },
  note: { alignSelf: "stretch", maxWidth: "100%", backgroundColor: "transparent", paddingVertical: 2 },
  top: { position: "absolute", left: 0, right: 0, flexDirection: "row", alignItems: "center", paddingLeft: GUTTER, paddingRight: GUTTER, paddingTop: 4 }, // the app's Chat | Canvas switch sits between the two buttons
  topBtn: { width: 54, height: 54 },
  topTap: { width: 54, height: 54, borderRadius: 27 },
  dock: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: GUTTER, gap: 8 },
  bar: { flexDirection: "row", alignItems: "flex-end", gap: 10 },
  field: { flexDirection: "row", alignItems: "flex-end", minHeight: 56, paddingHorizontal: 4 },
  inBtn: { width: 48, height: 48, minWidth: 48, minHeight: 48, margin: 4, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  remove: { width: 44, height: 44, minWidth: 44, minHeight: 44, borderRadius: 22 },
  docThumb: { alignItems: "center", justifyContent: "center", backgroundColor: C.tint },
  errorCard: { alignSelf: "stretch", gap: 6, padding: 14, borderRadius: 18, backgroundColor: C.errorSoft, borderWidth: 1, borderColor: C.errorLine },
  errorHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  errorTitle: { color: C.error, fontSize: 15, fontWeight: "700" },
  errorText: { color: C.text, fontSize: 14, lineHeight: 20 },
  retry: { flexDirection: "row", alignSelf: "flex-start", gap: 6, marginTop: 4, paddingHorizontal: 14, height: 38, minHeight: 38, borderRadius: 19, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border },
  retryText: { color: C.text, fontSize: 14, fontWeight: "600" },
  title: { fontWeight: "800", fontSize: 20, lineHeight: 26, color: C.text, marginBottom: 4 },
  head: { fontWeight: "700", fontSize: 17, color: C.text, marginTop: 6 },
  text: { color: C.text, fontSize: 16, lineHeight: 25.6 }, // UI-23 §3.3 reading text, 16 / 1.6
  userText: { color: C.onInverse, fontSize: 16, lineHeight: 23 },
  stateBox: { alignSelf: "flex-start" },
  state: { overflow: "hidden", color: C.muted, fontSize: 13, fontWeight: "500", paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, backgroundColor: C.glassSmall },
  answerActs: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 8 },
  checkBtn: { minHeight: 48, paddingHorizontal: 20, borderRadius: 24 },
  checkText: { color: C.text, fontSize: 16, fontWeight: "600" },
  noteText: { color: C.control, fontSize: 12, lineHeight: 17 },
  muted: { color: C.muted, fontSize: 13 },
  pic: { width: 200, height: 150, borderRadius: 12, resizeMode: "cover" },
  acts: { flexDirection: "row", gap: 2, marginLeft: -10 },
  codeTap: { minHeight: 44, justifyContent: "center" },
  codeSize: { fontSize: 14, fontWeight: "600", textDecorationLine: "underline" },
  codeText: { fontFamily: "Menlo", fontSize: 12.5, lineHeight: 19, marginBottom: 6 },
  turn: { alignItems: "flex-end", gap: 2 },
  qActs: { flexDirection: "row", gap: 2, marginRight: -6 },
  qAct: { width: 40, height: 36, minHeight: 36, borderRadius: 18 },
  drawBtn: { flexDirection: "row", alignSelf: "flex-start", gap: 8, minHeight: 48, paddingHorizontal: 20, borderRadius: 24, backgroundColor: C.accent },
  drawText: { color: C.onAccent, fontSize: 16, fontWeight: "700" },
  act: { width: 48, height: 48 },
  workingRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4 },
  dots: { flexDirection: "row", gap: 3, width: 24 },
  pulse: { width: 5, height: 5, borderRadius: 3, backgroundColor: C.indicator },
  workingText: { flexShrink: 1, color: C.text, fontSize: 16, fontWeight: "500" },
  asks: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  ask: { paddingHorizontal: 14, minHeight: 40, borderRadius: 20, backgroundColor: C.learningSoft },
  askText: { color: C.learning, fontSize: 14, fontWeight: "600" },
  attach: { flexDirection: "row", alignItems: "center", gap: 10, padding: 6 },
  copyRow: { flex: 1, flexDirection: "row", gap: 10, justifyContent: "flex-start" },
  thumb: { width: 44, height: 44, borderRadius: 10 },
  status: { color: C.muted, fontSize: 13, paddingHorizontal: 12 },
  input: { flex: 1, minHeight: 56, maxHeight: 140, paddingHorizontal: 4, paddingTop: 17, paddingBottom: 15, fontSize: 17, lineHeight: 22, color: C.text },
  inputEmpty: { maxHeight: Math.max(56, 32 + 22 * PixelRatio.getFontScale()) }, // iOS keeps the old height when the text is cleared by code: after sending pasted code the empty box covered the answer
  goBack: { borderRadius: 28, backgroundColor: C.surface },
  go: { width: 56, height: 56, minWidth: 56, minHeight: 56, borderRadius: 28, backgroundColor: C.accent },
  micOn: { backgroundColor: C.learning, transform: [{ scale: 1.15 }] },
  micOff: { backgroundColor: C.error, transform: [{ scale: 1.15 }] },
  voiceBtn: { backgroundColor: C.inverse },
  recRow: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, height: 56, paddingHorizontal: 4 },
  recTime: { color: C.text, fontSize: 15, fontWeight: "600", fontVariant: ["tabular-nums"] },
  wordsText: { flex: 1, color: C.muted, fontSize: 16, fontWeight: "500" },
}));
