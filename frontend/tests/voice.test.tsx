import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AdvisorComposer } from "@/components/advisor";
import { loudness, WAVE_BARS } from "@/lib/voice";
import type { Health } from "@/lib/types";

class FakeRecorder {
  static isTypeSupported = (type: string) => type === "audio/webm;codecs=opus";
  state = "inactive";
  mimeType: string;
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor(public stream: { getTracks: () => { stop: () => void }[] }, options?: { mimeType?: string }) { this.mimeType = options?.mimeType ?? ""; }
  start() { this.state = "recording"; }
  stop() { this.state = "inactive"; this.ondataavailable?.({ data: new Blob(["voice"], { type: this.mimeType }) }); this.onstop?.(); }
}

const health = { language_provider: "openai", transcription_provider: "openai" } as Health;
const stop = vi.fn();

beforeEach(() => {
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop }] }) } });
});
afterEach(() => { vi.unstubAllGlobals(); stop.mockClear(); });

function Composer({ initial = "" }: { initial?: string }) {
  const [text, setText] = React.useState(initial);
  return <AdvisorComposer voiceSessionId="s1" health={health} text={text} onChange={setText} onSubmit={vi.fn()} disabled={false}/>;
}

describe("voice waveform", () => {
  it("measures loudness from microphone samples", () => {
    expect(loudness(new Uint8Array(64).fill(128))).toBe(0);
    const loud = new Uint8Array(64).map((_, i) => (i % 2 ? 228 : 28));
    expect(loudness(loud)).toBeGreaterThan(0.9);
  });

  it("draws live bars from the microphone while recording", async () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { frames.push(callback); return frames.length; });
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    class FakeContext {
      createAnalyser() { return { fftSize: 0, getByteTimeDomainData: (target: Uint8Array) => target.forEach((_, i) => { target[i] = i % 2 ? 228 : 28; }) }; }
      createMediaStreamSource() { return { connect: vi.fn() }; }
      close() { return Promise.resolve(); }
    }
    vi.stubGlobal("AudioContext", FakeContext);
    render(<Composer/>);
    await act(async () => { fireEvent.click(await screen.findByRole("button", { name: "语音输入" })); });
    await act(async () => { frames.shift()?.(1000); });
    const bars = screen.getByRole("img", { name: /波形/ }).querySelectorAll("span");
    expect(bars).toHaveLength(WAVE_BARS);
    expect((bars[bars.length - 1] as HTMLElement).style.height).not.toBe("8%");
    expect((bars[0] as HTMLElement).style.height).toBe("8%");
  });
});

describe("voice input", () => {
  it("records, turns speech into text in the box, and leaves sending to the user", async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({ text: "我一周吃两次鱼", provider: "openai" }) });
    vi.stubGlobal("fetch", fetch);
    render(<Composer initial="我30岁"/>);
    await act(async () => { fireEvent.click(await screen.findByRole("button", { name: "语音输入" })); });
    expect(screen.getByRole("img", { name: /波形/ })).toBeInTheDocument();
    expect(screen.getByLabelText(/正在听，已录 0:00/)).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "完成，转成文字" })); });
    await waitFor(() => expect(screen.getByRole("textbox")).toHaveValue("我30岁 我一周吃两次鱼"));
    const [url, request] = fetch.mock.calls[0];
    expect(url).toBe("/backend/api/sessions/s1/transcribe");
    expect(request.headers["Content-Type"]).toBe("audio/webm");
    expect(stop).toHaveBeenCalled(); // the microphone is released
    expect(screen.getByText(/录音不保存/)).toBeInTheDocument();
  });

  it("cancelling sends nothing", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    render(<Composer/>);
    await act(async () => { fireEvent.click(await screen.findByRole("button", { name: "语音输入" })); });
    fireEvent.click(screen.getByRole("button", { name: "取消录音" }));
    expect(fetch).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "语音输入" })).toBeInTheDocument();
  });

  it("explains a failure and keeps typing available", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, json: () => Promise.resolve({ detail: { code: "PROVIDER_ERROR", message: "没听清，可以再说一次，或者直接打字。" } }) }));
    render(<Composer/>);
    await act(async () => { fireEvent.click(await screen.findByRole("button", { name: "语音输入" })); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "完成，转成文字" })); });
    expect(await screen.findByRole("alert")).toHaveTextContent("没听清");
    expect(screen.getByRole("textbox")).toHaveValue("");
  });

  it("asks for microphone permission when it is refused", async () => {
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: vi.fn().mockRejectedValue(new Error("denied")) } });
    render(<Composer/>);
    await act(async () => { fireEvent.click(await screen.findByRole("button", { name: "语音输入" })); });
    expect(await screen.findByRole("alert")).toHaveTextContent("允许使用麦克风");
  });
});
