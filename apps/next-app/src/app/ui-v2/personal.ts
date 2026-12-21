"use client";
// V3.01 LI-5 / LI-9 on the web: the signed-in person's local preferences (Motion, Greet me by name, Continue where I
// left off) and the "last opened" record, both kept in this browser per Clerk user id (spec 04 §1, §6). A small
// module store so the V2 root (the backdrop) and the workspace read the same values without a provider above Clerk.
import { useSyncExternalStore } from 'react';
import { DEFAULT_PREFS, prefsStore, resumeStore, type KV, type Prefs, type Resume } from '@nx-learning/canvas-core';

const local: KV = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode: this visit only */ } },
  remove: (k) => { try { localStorage.removeItem(k); } catch { /* nothing kept */ } },
};
const prefsKv = prefsStore(local), resumeKv = resumeStore(local);

let state: { userId: string; prefs: Prefs } = { userId: '', prefs: DEFAULT_PREFS };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

/** The current person's preferences (defaults before sign-in). */
export const usePrefs = () => useSyncExternalStore(subscribe, () => state.prefs, () => DEFAULT_PREFS);

/** Loads the signed-in person's preferences; '' (signed out) goes back to the defaults. */
export async function loadPrefs(userId: string) {
  if (userId === state.userId) return;
  state = { userId, prefs: userId ? await prefsKv.read(userId) : await prefsKv.device() };
  emit();
}
// signed out (sign-in, sign-up): this browser's last "Animated background" choice
if (typeof window !== 'undefined') void prefsKv.device().then((prefs) => { if (!state.userId) { state = { userId: '', prefs }; emit(); } });

/** Saves a preference change. Turning "Continue where I left off" off also clears the record (04 §6). */
export async function setPrefs(next: Partial<Prefs>) {
  state = { ...state, prefs: { ...state.prefs, ...next } };
  emit();
  if (!state.userId) return;
  await prefsKv.write(state.userId, state.prefs);
  if (next.resume === false) await resumeKv.clear(state.userId);
}

// ---------------------------------------------------------------- last opened

export const readResume = (userId: string) => resumeKv.read(userId);
export const clearResume = (userId: string) => resumeKv.clear(userId);

let current: { userId: string; projectId: string; title: string } | null = null;
let pendingScene: { projectId: string; scene: number } | null = null;

/** The workspace says which project is open (or none); the record is written only when the person allows it. */
export function openedProject(userId: string, project: { id: string; name: string } | null) {
  current = project && userId ? { userId, projectId: project.id, title: project.name } : null;
  if (current && state.prefs.resume) void resumeKv.read(userId).then((r) => {
    if (!current || r?.projectId === current.projectId) return; // the same project keeps its scene until the Studio says more
    void resumeKv.write(userId, { projectId: current.projectId, title: current.title, scene: 0, scenes: 0, at: new Date().toISOString() });
  });
}

/** The Studio reports the story and scene on screen; overwritten on every change (one record per person). */
export function openedScene(story: string | undefined, scene: number, scenes: number) {
  if (!current || !state.prefs.resume) return;
  const r: Resume = { projectId: current.projectId, title: current.title, ...(story && { story }), scene, scenes, at: new Date().toISOString() };
  void resumeKv.write(current.userId, r);
}

/** Resume asks the Studio to open at the stored scene once. */
export const resumeAt = (projectId: string, scene: number) => { pendingScene = { projectId, scene }; };
export function takeResumeScene(projectId: string): number | null {
  if (pendingScene?.projectId !== projectId) return null;
  const { scene } = pendingScene; pendingScene = null; return scene;
}
