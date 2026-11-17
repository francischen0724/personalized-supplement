import React from "react";
import { readFileSync } from "node:fs";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { DemoApp } from "@/components/demo-app";

const legacy = vi.hoisted(() => ({ create: vi.fn(), clearError: vi.fn(), refresh: vi.fn() }));
vi.mock("@/lib/use-demo", () => ({ useDemo: () => ({ ...legacy, config: { fields: { fields: [] } },
  health: { language_provider: "mock" }, runs: [], loading: false, linkedSession: false }) }));
const config = JSON.parse(readFileSync("../backend/app/data/demo2.json", "utf8"));
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); vi.clearAllMocks();
  vi.stubGlobal("scrollTo", vi.fn());
  vi.stubGlobal("fetch", vi.fn(async (url: string) => ({ ok: true, status: 200,
    json: async () => url.endsWith("/config") ? { config, provider: "mock", examples: [] } : {
      id: "ai-session", profile: { version: 0, fields: {} }, question: { id: "Q02", text: { zh: "你今年多少岁？", en: "How old are you?" }, field_ids: ["age"] },
      attempts: {}, skipped: {}, turns: [], pending_input: null, plan: null, history: [], missing_fields: ["age"], status: "collecting", config, provider: "mock",
    } })));
});

it("routes the existing Advisor entry to Demo 2 without creating a legacy questionnaire", async () => {
  render(<DemoApp/>);
  fireEvent.click(screen.getByRole("button", { name: "和 Advisor 聊聊" }));
  await waitFor(() => expect(fetch).toHaveBeenCalledWith(expect.stringContaining("/api/demo2/config"), expect.anything()));
  expect(legacy.create).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "ABL，返回首页" })).toBeInTheDocument();
  await screen.findByRole("heading", { name: "你今年多少岁？" });
  expect(localStorage.getItem("abl.demo2.session")).toBe("ai-session");
  expect(localStorage.getItem("zhiyang-session-v1")).toBeNull();
});

it("routes standard entry to the same Demo 2 profile and supports switching to chat", async () => {
  render(<DemoApp/>);
  fireEvent.click(screen.getByRole("button", { name: "按模块填写问卷" }));
  await screen.findByRole("heading", { name: "按模块填写" });
  expect(legacy.create).not.toHaveBeenCalled();
  expect(localStorage.getItem("abl.demo2.session")).toBe("ai-session");
  fireEvent.click(screen.getByRole("button", { name: "切换到引导对话" }));
  expect(await screen.findByRole("textbox", { name: "描述你的情况" })).toBeInTheDocument();
  expect(localStorage.getItem("abl.demo2.session")).toBe("ai-session");
});
