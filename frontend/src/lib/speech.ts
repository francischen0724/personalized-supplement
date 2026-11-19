"use client";
import { useSyncExternalStore } from "react";

/**
 * Read-aloud for Advisor replies: one message at a time. With the real provider the
 * backend returns an OpenAI voice (MP3); in mock mode the browser's own speech
 * synthesis reads the text, so nothing leaves the machine. Nothing is stored.
 */
type State = { id: string; phase: "loading" | "playing" } | null;

let state: State = null;
let provider = "browser";
let audio: HTMLAudioElement | null = null;
let request = 0;
const listeners = new Set<() => void>();
const cache = new Map<string, string>();

function set(next: State) { state = next; listeners.forEach(listener => listener()); }

export function setSpeechProvider(next?: string | null) { provider = next || "browser"; }

export function readAloudSupported() {
  return typeof window !== "undefined" && (provider !== "browser" || "speechSynthesis" in window);
}

export function stopReading() {
  request += 1;
  if (audio) { audio.pause(); audio = null; }
  if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  set(null);
}

export async function toggleReading(id: string, text: string, sessionId: string): Promise<string | undefined> {
  if (state?.id === id) { stopReading(); return; }
  stopReading();
  const mine = ++request;
  if (provider === "browser") {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = /[\u4e00-\u9fff]/.test(text) ? "zh-CN" : "en-US";
    utterance.rate = 0.95;
    utterance.onend = utterance.onerror = () => { if (state?.id === id) set(null); };
    set({ id, phase: "playing" });
    window.speechSynthesis.speak(utterance);
    return;
  }
  set({ id, phase: "loading" });
  try {
    let url = cache.get(text);
    if (!url) {
      const response = await fetch(`/backend/api/sessions/${encodeURIComponent(sessionId)}/speech`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
      if (!response.ok) throw new Error("speech");
      url = URL.createObjectURL(await response.blob());
      cache.set(text, url);
    }
    if (mine !== request) return;
    audio = new Audio(url);
    audio.onended = () => { if (state?.id === id) set(null); };
    set({ id, phase: "playing" });
    await audio.play();
  } catch {
    if (mine === request) set(null);
    return "暂时读不出来，可以稍后再试。";
  }
}

export function useReading(id: string) {
  const current = useSyncExternalStore(
    listener => { listeners.add(listener); return () => listeners.delete(listener); },
    () => state,
    () => null,
  );
  return current?.id === id ? current.phase : undefined;
}
