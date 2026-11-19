import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LabelScan, WearablePortrait } from "@/components/connectors";

describe("label photo demo", () => {
  it("shows ingredients from sample labels and confirms the matching demo products", () => {
    const onConfirm = vi.fn();
    render(<LabelScan disabled={false} onConfirm={onConfirm}/>);
    expect(screen.queryByText(/识别到的成分/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "鱼油软胶囊（示例标签）" }));
    fireEvent.click(screen.getByRole("button", { name: "甘氨酸镁（示例标签）" }));
    expect(screen.getByText("识别到的成分：Omega-3、镁")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /确认，这些是我在吃的/ }));
    expect(onConfirm).toHaveBeenCalledWith(["mock_omega3_fish", "mock_magnesium"]);
  });

  it("says an uploaded photo is not read in the demo", () => {
    const { container } = render(<LabelScan disabled={false} onConfirm={vi.fn()}/>);
    const input = container.querySelector("input[type=file]") as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["x"], "label.jpg", { type: "image/jpeg" })] } });
    expect(screen.getByText(/演示版不会上传或识别图片/)).toBeTruthy();
  });
});

describe("wearable portrait demo", () => {
  beforeEach(() => localStorage.clear());

  it("asks for consent, shows sample data and a lifestyle group, and can disconnect", () => {
    render(<WearablePortrait sessionId="w1" answers={{ age: 30, exercise_sessions_per_week: 4, sleep_hours: 6 }} disabled={false}/>);
    fireEvent.click(screen.getByRole("button", { name: "Oura" }));
    expect(screen.getByText(/只用于给你归类/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "同意并连接（模拟）" }));
    expect(screen.getByText("10,000")).toBeTruthy();
    expect(screen.getByText("规律运动型")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "像我" }));
    expect(screen.getByText("已确认")).toBeTruthy();
    expect(JSON.parse(localStorage.getItem("abl-portrait-w1")!)).toEqual({ device: "Oura", confirmed: true });
    fireEvent.click(screen.getByRole("button", { name: "断开" }));
    expect(localStorage.getItem("abl-portrait-w1")).toBeNull();
    expect(screen.getByRole("button", { name: "Apple Watch" })).toBeTruthy();
  });

  it("cancelling consent connects nothing", () => {
    render(<WearablePortrait sessionId="w2" answers={{ age: 65 }} disabled={false}/>);
    fireEvent.click(screen.getByRole("button", { name: "WHOOP" }));
    fireEvent.click(screen.getByRole("button", { name: "取消" }));
    expect(localStorage.getItem("abl-portrait-w2")).toBeNull();
    expect(screen.queryByText("银发族")).toBeNull();
  });
});
