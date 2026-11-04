import React from "react";
import { act, render } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ProgressiveText } from "@/components/progressive-text";

it("reveals a fresh validated reply and renders restored history immediately", () => {
  vi.useFakeTimers();
  try {
    const text = "这是已经完整校验的回复文字。";
    const { container, rerender } = render(<ProgressiveText text={text} animate/>);
    expect(container.textContent).toBe("");
    act(() => vi.advanceTimersByTime(100));
    expect(container.textContent!.length).toBeGreaterThan(0);
    expect(container.textContent!.length).toBeLessThan(text.length);
    act(() => vi.advanceTimersByTime(2500));
    expect(container.textContent).toBe(text);
    expect(container.querySelector('[data-revealing="true"]')).toBeNull();
    rerender(<ProgressiveText text="恢复的历史回复"/>);
    expect(container.textContent).toBe("恢复的历史回复");
  } finally { vi.useRealTimers(); }
});
