// A spoken sentence is kept for a second export, and expires KEEP_CLIP_MS after its last use.
import { jest } from "@jest/globals"; // not a global when the suite runs as ES modules
import { KEEP_CLIP_MS, speakAll } from "./video";

class Clip { length: number; constructor(o: { length: number }) { this.length = o.length; } getChannelData() { return new Float32Array(this.length); } copyToChannel() { /* silent */ } }
Object.assign(globalThis, { AudioBuffer: Clip, OfflineAudioContext: class { decodeAudioData = async () => new Clip({ length: 4 }); } });

test("a clip is reused, then expires after its last use; a failed one is not kept", async () => {
  jest.useFakeTimers();
  let sent = 0, ok = true;
  const send = (async () => { sent++; return { ok, status: 500, json: async () => ({ error: "down" }), arrayBuffer: async () => new ArrayBuffer(8) }; }) as unknown as typeof fetch;
  const speak = (text = "Hello") => speakAll("/api/speech", [text], "her", new AbortController().signal, () => undefined, send);
  await speak(); await speak();
  expect(sent).toBe(1);
  jest.advanceTimersByTime(KEEP_CLIP_MS - 1); await speak(); // used again: its time starts over
  jest.advanceTimersByTime(KEEP_CLIP_MS - 1); await speak();
  expect(sent).toBe(1);
  jest.advanceTimersByTime(KEEP_CLIP_MS); await speak();
  expect(sent).toBe(2);
  ok = false; await expect(speak("Bye")).rejects.toThrow("down");
  ok = true; await speak("Bye");
  expect(sent).toBe(4);
  jest.runOnlyPendingTimers();
  expect(jest.getTimerCount()).toBe(0);
  jest.useRealTimers();
});
