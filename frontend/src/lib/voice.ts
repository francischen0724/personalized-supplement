"use client";
import { useEffect, useRef, useState } from "react";

/**
 * Voice input like ChatGPT dictation: tap to record, tap again to turn it into text in
 * the input box, where the user can read and edit it before sending. The audio is sent
 * once for transcription and not kept; the text then follows the same path as typing.
 */
export const MAX_RECORDING_SECONDS = 60;

const CANDIDATES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];

export function voiceSupported() {
  return typeof window !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia) && typeof window.MediaRecorder !== "undefined";
}

function pickMimeType() {
  return CANDIDATES.find(type => typeof MediaRecorder.isTypeSupported === "function" && MediaRecorder.isTypeSupported(type));
}

export class VoiceError extends Error {}

export async function transcribe(sessionId: string, audio: Blob): Promise<string> {
  const type = (audio.type || "audio/webm").split(";")[0];
  let response: Response;
  try {
    response = await fetch(`/backend/api/sessions/${encodeURIComponent(sessionId)}/transcribe`, { method: "POST", headers: { "Content-Type": type }, body: audio });
  } catch {
    throw new VoiceError("暂时连不上服务，可以直接打字。");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new VoiceError(typeof data?.detail?.message === "string" ? data.detail.message : "没听清，可以再说一次，或者直接打字。");
  return String(data?.text ?? "").trim();
}

export type VoiceState = "idle" | "recording" | "transcribing";

/** How many recent loudness samples the waveform shows, newest on the right. */
export const WAVE_BARS = 96;
const SAMPLE_MS = 60;

/** Loudness 0..1 of one frame of microphone samples (RMS, lifted so speech is visible). */
export function loudness(samples: Uint8Array) {
  let sum = 0;
  for (const value of samples) { const centered = (value - 128) / 128; sum += centered * centered; }
  const rms = Math.sqrt(sum / Math.max(samples.length, 1));
  return Math.min(1, Math.sqrt(rms) * 1.6);
}

/** Recording state for one voice button. `finish` returns the recording; `cancel` drops it. */
export function useVoiceRecorder(onLimit: () => void) {
  const [state, setState] = useState<VoiceState>("idle");
  const [seconds, setSeconds] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<number | undefined>(undefined);
  const limit = useRef(onLimit);
  limit.current = onLimit;
  // Live loudness for the waveform; empty when the browser has no Web Audio.
  const [levels, setLevels] = useState<number[]>([]);
  const audio = useRef<{ context: AudioContext; frame: number } | null>(null);

  function listen(stream: MediaStream) {
    const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Context) return;
    const context = new Context();
    const analyser = context.createAnalyser();
    analyser.fftSize = 512;
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    let last = 0;
    const tick = (time: number) => {
      if (time - last >= SAMPLE_MS) {
        last = time;
        analyser.getByteTimeDomainData(samples);
        const level = loudness(samples);
        setLevels(previous => [...previous, level].slice(-WAVE_BARS));
      }
      if (audio.current) audio.current.frame = requestAnimationFrame(tick);
    };
    audio.current = { context, frame: requestAnimationFrame(tick) };
  }

  function release() {
    window.clearInterval(timer.current);
    if (audio.current) { cancelAnimationFrame(audio.current.frame); void audio.current.context.close().catch(() => undefined); audio.current = null; }
    recorder.current?.stream.getTracks().forEach(track => track.stop());
    recorder.current = null;
    setLevels([]);
  }
  useEffect(() => release, []);

  async function start() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mimeType = pickMimeType();
    const next = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    chunks.current = [];
    next.ondataavailable = event => { if (event.data.size) chunks.current.push(event.data); };
    next.start();
    recorder.current = next;
    try { listen(stream); } catch { /* The waveform is decoration; recording still works. */ }
    setSeconds(0);
    setState("recording");
    timer.current = window.setInterval(() => setSeconds(value => {
      if (value + 1 >= MAX_RECORDING_SECONDS) limit.current();
      return value + 1;
    }), 1000);
  }

  function finish(): Promise<Blob | undefined> {
    const current = recorder.current;
    if (!current) return Promise.resolve(undefined);
    return new Promise(resolve => {
      current.onstop = () => {
        const blob = new Blob(chunks.current, { type: current.mimeType || chunks.current[0]?.type || "audio/webm" });
        release();
        resolve(blob.size ? blob : undefined);
      };
      current.stop();
    });
  }

  function cancel() {
    const current = recorder.current;
    if (current) { current.onstop = null; if (current.state !== "inactive") current.stop(); }
    release();
    setState("idle");
  }

  return { state, setState, seconds, levels, start, finish, cancel };
}
