import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WearablePortrait } from "@/components/connectors";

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
