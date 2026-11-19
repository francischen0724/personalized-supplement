import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { ReadAloud } from "@/components/advisor";
import { setSpeechProvider, stopReading } from "@/lib/speech";

afterEach(() => { stopReading(); vi.unstubAllGlobals(); });

describe("read-aloud on Advisor messages", () => {
  it("plays the OpenAI voice for a reply, shows it playing, and stops on a second tap", async () => {
    setSpeechProvider("openai");
    const play = vi.fn().mockResolvedValue(undefined), pause = vi.fn();
    vi.stubGlobal("Audio", class { play = play; pause = pause; onended = null; constructor(public src: string) {} });
    vi.stubGlobal("URL", { ...URL, createObjectURL: vi.fn().mockReturnValue("blob:voice") });
    const fetch = vi.fn().mockResolvedValue({ ok: true, blob: () => Promise.resolve(new Blob(["mp3"], { type: "audio/mpeg" })) });
    vi.stubGlobal("fetch", fetch);
    render(<ReadAloud id="r1" text="好的，30岁已经记下。" sessionId="s1"/>);
    await act(async () => { fireEvent.click(await screen.findByRole("button", { name: "朗读这条回复" })); });
    expect(fetch).toHaveBeenCalledWith("/backend/api/sessions/s1/speech", expect.objectContaining({ method: "POST", body: JSON.stringify({ text: "好的，30岁已经记下。" }) }));
    expect(play).toHaveBeenCalled();
    const stop = screen.getByRole("button", { name: "停止朗读" });
    expect(stop).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(stop);
    expect(pause).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "朗读这条回复" })).toBeInTheDocument();
  });

  it("uses the browser's own voice in mock mode", async () => {
    setSpeechProvider("browser");
    const speak = vi.fn(), cancel = vi.fn();
    vi.stubGlobal("speechSynthesis", { speak, cancel });
    vi.stubGlobal("SpeechSynthesisUtterance", class { lang = ""; rate = 1; onend = null; onerror = null; constructor(public text: string) {} });
    Object.defineProperty(window, "speechSynthesis", { configurable: true, value: { speak, cancel } });
    render(<ReadAloud id="r2" text="你好" sessionId="s1"/>);
    await act(async () => { fireEvent.click(await screen.findByRole("button", { name: "朗读这条回复" })); });
    expect(speak).toHaveBeenCalledWith(expect.objectContaining({ text: "你好", lang: "zh-CN" }));
  });

  it("says when the voice could not be made", async () => {
    setSpeechProvider("openai");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
    render(<ReadAloud id="r3" text="再说一次" sessionId="s1"/>);
    await act(async () => { fireEvent.click(await screen.findByRole("button", { name: "朗读这条回复" })); });
    expect(await screen.findByRole("alert")).toHaveTextContent("暂时读不出来");
  });
});
